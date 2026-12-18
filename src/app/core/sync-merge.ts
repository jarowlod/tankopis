import { Attachment, FuelEntry, Reminder, Vehicle, VehicleEvent } from './models';

/** Photo metadata: the image itself travels as a separate Drive file, so the data file stays small. */
export type AttachmentMeta = Omit<Attachment, 'data'>;

/** Everything that is synchronized, as rows of each table. */
export interface SyncData {
  vehicles: Vehicle[];
  events: VehicleEvent[];
  fuelEntries: FuelEntry[];
  reminders: Reminder[];
  attachments: AttachmentMeta[];
}

export const SYNC_TABLES = ['vehicles', 'events', 'fuelEntries', 'reminders', 'attachments'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/** Per table: row key -> row hash. Kept after each sync as the common ancestor for the next three-way merge. */
export type SyncHashes = Record<SyncTable, Record<string, string>>;

export const rowKey = (table: SyncTable, row: object): string =>
  String((row as Record<string, unknown>)[table === 'fuelEntries' ? 'eventId' : 'id']);

export function emptyData(): SyncData {
  return { vehicles: [], events: [], fuelEntries: [], reminders: [], attachments: [] };
}

export const isEmpty = (d: SyncData) => SYNC_TABLES.every(t => d[t].length === 0);

export function hashData(d: SyncData): SyncHashes {
  const out = {} as SyncHashes;
  for (const t of SYNC_TABLES) out[t] = Object.fromEntries((d[t] as object[]).map(r => [rowKey(t, r), hashRow(r)]));
  return out;
}

/** Hash of a row with sorted keys; null and missing fields are the same (SQLite and JSON may differ there). */
export function hashRow(row: object): string {
  const r = row as Record<string, unknown>;
  const norm = Object.keys(r).filter(k => r[k] != null).sort().map(k => [k, r[k]]);
  return cyrb53(JSON.stringify(norm));
}

/** 53-bit string hash (cyrb53, public domain): enough to tell row versions apart, not a security measure. */
function cyrb53(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export interface MergeResult {
  data: SyncData;
  /** Rows changed on both sides since the last sync; the local version was kept. */
  conflicts: number;
}

/**
 * Three-way merge per row, by id. `base` holds the row hashes from the last successful sync of this device
 * (null on the first sync: then both sides are simply joined).
 * - changed on one side only: that side wins, including deletion;
 * - changed on both sides: this device wins (it is the one the user is holding);
 * - deleted on one side, edited on the other: the edit wins.
 * Children whose parent is gone afterwards (event without vehicle etc.) are dropped, like ON DELETE CASCADE would.
 */
export function mergeData(local: SyncData, remote: SyncData | null, base: SyncHashes | null): MergeResult {
  if (!remote) return { data: local, conflicts: 0 };
  let conflicts = 0;
  const out = emptyData();
  for (const t of SYNC_TABLES) {
    const l = new Map((local[t] as object[]).map(r => [rowKey(t, r), r]));
    const r = new Map((remote[t] as object[]).map(x => [rowKey(t, x), x]));
    const b = base?.[t] ?? {};
    const rows: object[] = [];
    for (const key of new Set([...l.keys(), ...r.keys()])) {
      const lr = l.get(key), rr = r.get(key), bh = b[key];
      if (lr && rr) {
        const lh = hashRow(lr), rh = hashRow(rr);
        if (lh === rh || rh === bh) rows.push(lr);
        else if (lh === bh) rows.push(rr);
        else { rows.push(lr); conflicts++; }
      } else if (lr) {
        // Missing remotely: deleted there if this device already synced it unchanged.
        if (bh === undefined || hashRow(lr) !== bh) rows.push(lr);
      } else if (rr) {
        if (bh === undefined || hashRow(rr) !== bh) rows.push(rr);
      }
    }
    (out[t] as object[]) = rows;
  }
  return { data: dropOrphans(out), conflicts };
}

function dropOrphans(d: SyncData): SyncData {
  const vehicles = new Set(d.vehicles.map(v => v.id));
  const events = d.events.filter(e => vehicles.has(e.vehicleId));
  const eventIds = new Set(events.map(e => e.id));
  return {
    vehicles: d.vehicles,
    events,
    fuelEntries: d.fuelEntries.filter(f => eventIds.has(f.eventId)),
    reminders: d.reminders.filter(r => vehicles.has(r.vehicleId)),
    attachments: d.attachments.filter(a => eventIds.has(a.eventId)),
  };
}

/** Rows to write and keys to delete to turn `from` into `to`. */
export interface SyncDiff {
  upsert: { [T in SyncTable]: SyncData[T] };
  remove: Record<SyncTable, string[]>;
}

export function diffData(from: SyncData, to: SyncData): SyncDiff {
  const upsert = emptyData();
  const remove = {} as Record<SyncTable, string[]>;
  const fromH = hashData(from);
  const toH = hashData(to);
  for (const t of SYNC_TABLES) {
    (upsert[t] as object[]) = (to[t] as object[]).filter(r => fromH[t][rowKey(t, r)] !== toH[t][rowKey(t, r)]);
    remove[t] = Object.keys(fromH[t]).filter(k => !(k in toH[t]));
  }
  return { upsert, remove };
}

export const diffSize = (d: SyncDiff) => SYNC_TABLES.reduce((n, t) => n + d.upsert[t].length + d.remove[t].length, 0);

export function sameHashes(a: SyncHashes, b: SyncHashes): boolean {
  return SYNC_TABLES.every(t => {
    const ka = Object.keys(a[t]);
    return ka.length === Object.keys(b[t]).length && ka.every(k => a[t][k] === b[t][k]);
  });
}
