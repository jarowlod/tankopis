import { inject, Injectable, signal } from '@angular/core';
import { DbService } from './db.service';
import { DriveClient } from './drive';
import { GoogleAuthService, SignInRequired } from './google-auth';
import { RepoService } from './repo.service';
import {
  diffData, diffSize, hashData, isEmpty, mergeData, sameHashes, SYNC_TABLES, SyncData, SyncHashes,
} from './sync-merge';

const DATA_FILE = 'tankopis-data.json';
const PHOTO_PREFIX = 'photo-';
const photoName = (id: string) => `${PHOTO_PREFIX}${id}`;
const STATE_KEY = 'tk-sync';
const AFTER_WRITE_MS = 2000;

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'signin' | 'error';
/** First sync with data on both sides: join them, or keep one side only. */
export type FirstSync = 'merge' | 'remote' | 'local';

interface Stored {
  enabled: boolean;
  email: string | null;
  lastSync: string | null;
  /** Row hashes after the last successful sync: the common ancestor for the next merge. */
  base: SyncHashes | null;
}

interface RemoteFile extends SyncData {
  app: 'tankopis';
  format: 'drive-sync';
  version: 1;
  updatedAt: string;
}

/**
 * Offline-first sync of the whole database with the hidden app folder on the user's Google Drive.
 * Runs at start, after every save (debounced), when the app comes back to the foreground or online, and on demand.
 * Layout on Drive: tankopis-data.json (all rows, photos without image data) + one photo-<id> file per photo.
 * Merge rules: see mergeData().
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly auth = inject(GoogleAuthService);
  private readonly repo = inject(RepoService);
  private readonly db = inject(DbService);

  readonly available = this.auth.available;
  private stored: Stored = readStored();
  readonly status = signal<SyncStatus>(this.stored.enabled ? 'idle' : 'off');
  readonly email = signal(this.stored.email);
  readonly lastSync = signal(this.stored.lastSync);
  readonly message = signal('');

  private running: Promise<void> | null = null;
  private again = false;
  private timer?: ReturnType<typeof setTimeout>;

  /** Called once after the database is open. Never blocks the start: sync runs in the background. */
  start(): void {
    if (!this.available) return;
    this.auth.preload().catch(() => undefined);
    this.db.changes.subscribe(() => this.schedule(AFTER_WRITE_MS));
    window.addEventListener('online', () => this.schedule(0));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.schedule(0);
    });
    this.schedule(0);
  }

  /**
   * Connects the Google account and runs the first sync. Call straight from a tap (the browser opens the
   * Google popup only then). `choose` is asked only when both this device and Drive already hold data.
   */
  async connect(choose: () => Promise<FirstSync | null>): Promise<void> {
    const drive = this.drive(true);
    try {
      this.status.set('syncing');
      this.message.set('');
      const email = await drive.email();
      if (email !== this.stored.email) this.stored.base = null;
      const remote = await this.readRemote(drive);
      let strategy: FirstSync = 'merge';
      if (!this.stored.base && remote.data && !isEmpty(remote.data) && !isEmpty(await this.repo.syncData())) {
        const picked = await choose();
        if (!picked) {
          this.status.set(this.stored.enabled ? 'idle' : 'off');
          return;
        }
        strategy = picked;
      }
      this.save({ enabled: true, email });
      this.email.set(email);
      await this.run(true, strategy);
    } catch (e) {
      this.fail(e);
      throw e;
    }
  }

  /** Stops syncing on this device and withdraws the app's access. Data stays both here and on Drive. */
  async disconnect(): Promise<void> {
    clearTimeout(this.timer);
    await this.auth.revoke();
    this.save({ enabled: false, email: null, lastSync: null, base: null });
    this.email.set(null);
    this.lastSync.set(null);
    this.message.set('');
    this.status.set('off');
  }

  /** "Synchronizuj teraz": from a tap, so it may renew the Google sign-in. */
  syncNow(): Promise<void> {
    return this.run(true);
  }

  private schedule(delay: number): void {
    if (!this.stored.enabled) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(false).catch(() => undefined), delay);
  }

  /** One sync at a time; a request during a run makes one more run afterwards. */
  private run(interactive: boolean, strategy: FirstSync = 'merge'): Promise<void> {
    if (!this.stored.enabled) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    if (!navigator.onLine) {
      this.status.set('offline');
      return Promise.resolve();
    }
    this.status.set('syncing');
    this.running = this.sync(this.drive(interactive), strategy)
      .then(() => {
        this.status.set('idle');
        this.message.set('');
      }, e => {
        this.fail(e);
        if (interactive) throw e;
      })
      .finally(() => {
        this.running = null;
        if (this.again) {
          this.again = false;
          this.schedule(0);
        }
      });
    return this.running;
  }

  private async sync(drive: DriveClient, strategy: FirstSync): Promise<void> {
    const remote = await this.readRemote(drive);
    for (let attempt = 0; ; attempt++) {
      const local = await this.repo.syncData();
      const merged: SyncData = { ...(strategy === 'local' || !remote.data ? local
        : strategy === 'remote' ? remote.data
        : mergeData(local, remote.data, this.stored.base).data) };

      // Images of photos this device does not have yet.
      const localPhotos = new Set(local.attachments.map(a => a.id));
      const photos = new Map<string, string>();
      for (const a of merged.attachments) {
        const fileId = remote.files.get(photoName(a.id));
        if (!localPhotos.has(a.id) && fileId) photos.set(a.id, await drive.download(fileId));
      }
      merged.attachments = merged.attachments.filter(a => localPhotos.has(a.id) || photos.has(a.id));

      const diff = diffData(local, merged);
      if (diffSize(diff)) {
        // A save made while we were downloading would be undone by this diff: start over with fresh local data.
        if (!sameHashes(hashData(await this.repo.syncData()), hashData(local))) {
          if (attempt < 3) continue;
          throw new Error('Dane zmieniały się w trakcie synchronizacji, spróbuj ponownie');
        }
        await this.repo.applySync(diff, photos);
      }

      // Photos first, data file last: the data file never points at a photo that is not on Drive yet.
      const files = remote.files;
      for (const a of merged.attachments) {
        if (files.has(photoName(a.id))) continue;
        const data = photos.get(a.id) ?? await this.repo.attachmentData(a.id);
        if (data) await drive.create(photoName(a.id), data, 'text/plain');
      }
      const mergedHashes = hashData(merged);
      if (!remote.data || !sameHashes(hashData(remote.data), mergedHashes)) {
        const body: RemoteFile = { app: 'tankopis', format: 'drive-sync', version: 1, updatedAt: new Date().toISOString(), ...merged };
        const json = JSON.stringify(body);
        const id = files.get(DATA_FILE);
        if (id) await drive.update(id, json, 'application/json');
        else await drive.create(DATA_FILE, json, 'application/json');
      }
      const keep = new Set(merged.attachments.map(a => photoName(a.id)));
      for (const [name, id] of files) if (name.startsWith(PHOTO_PREFIX) && !keep.has(name)) await drive.remove(id);

      const now = new Date().toISOString();
      this.save({ base: mergedHashes, lastSync: now });
      this.lastSync.set(now);
      return;
    }
  }

  /** Drive file list (name -> id) and the parsed data file (null when nothing was synced yet). */
  private async readRemote(drive: DriveClient): Promise<{ files: Map<string, string>; data: SyncData | null }> {
    const files = new Map((await drive.listFiles()).map(f => [f.name, f.id]));
    const id = files.get(DATA_FILE);
    return { files, data: id ? parseRemote(await drive.download(id)) : null };
  }

  private drive(interactive: boolean): DriveClient {
    return new DriveClient(() => this.auth.getToken(interactive), () => this.auth.invalidate());
  }

  private fail(e: unknown): void {
    if (e instanceof SignInRequired) {
      this.status.set('signin');
      this.message.set('Sesja Google wygasła. Dotknij „Synchronizuj teraz”.');
    } else {
      this.status.set(navigator.onLine ? 'error' : 'offline');
      this.message.set(e instanceof Error ? e.message : String(e));
    }
  }

  private save(patch: Partial<Stored>): void {
    this.stored = { ...this.stored, ...patch };
    localStorage.setItem(STATE_KEY, JSON.stringify(this.stored));
  }
}

function parseRemote(text: string): SyncData {
  const r = JSON.parse(text) as Partial<RemoteFile>;
  if (r.app !== 'tankopis' || r.format !== 'drive-sync' || r.version !== 1 || !SYNC_TABLES.every(t => Array.isArray(r[t]))) {
    throw new Error('Plik na Google Drive nie pochodzi z tej wersji Tankopisu');
  }
  return { vehicles: r.vehicles!, events: r.events!, fuelEntries: r.fuelEntries!, reminders: r.reminders!, attachments: r.attachments! };
}

function readStored(): Stored {
  const empty: Stored = { enabled: false, email: null, lastSync: null, base: null };
  try {
    return { ...empty, ...JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') };
  } catch {
    return empty;
  }
}
