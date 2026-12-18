import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, capSQLiteSet, SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import { defineCustomElements as defineJeepSqlite } from 'jeep-sqlite/loader';
import { Subject } from 'rxjs';
import { EVENT_TYPES } from './models';

const DB_NAME = 'tankopis';

const EVENT_TABLE = (name: string) => `CREATE TABLE IF NOT EXISTS ${name} (
  id TEXT PRIMARY KEY,
  vehicleId TEXT NOT NULL REFERENCES vehicle(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN (${EVENT_TYPES.map(t => `'${t}'`).join(',')})),
  date TEXT NOT NULL, odometer REAL, cost REAL, note TEXT
);`;

// shortcut: CREATE IF NOT EXISTS plus the event-type rebuild below; add PRAGMA user_version migrations for other column changes.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS vehicle (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, make TEXT, model TEXT, plate TEXT, fuelType TEXT, createdAt TEXT NOT NULL
);
${EVENT_TABLE('event')}
CREATE INDEX IF NOT EXISTS ix_event_vehicle_date ON event(vehicleId, date);
CREATE TABLE IF NOT EXISTS fuel_entry (
  eventId TEXT PRIMARY KEY REFERENCES event(id) ON DELETE CASCADE,
  liters REAL NOT NULL, pricePerLiter REAL, fullTank INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS reminder (
  id TEXT PRIMARY KEY,
  vehicleId TEXT NOT NULL REFERENCES vehicle(id) ON DELETE CASCADE,
  title TEXT NOT NULL, dueDate TEXT, dueOdometer REAL, done INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS attachment (
  id TEXT PRIMARY KEY,
  eventId TEXT NOT NULL REFERENCES event(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('RECEIPT','ODOMETER','OTHER')), mime TEXT NOT NULL, data TEXT NOT NULL, createdAt TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_attachment_event ON attachment(eventId);`;

// One-time move when the "Wymiana oleju" category appeared: services whose note talks about oil.
const OIL_CHANGE_FROM_SERVICE = `UPDATE event SET type = 'OIL_CHANGE' WHERE type = 'SERVICE'
  AND (lower(note) LIKE '%olej%' OR lower(note) LIKE '%oil%' OR replace(lower(note), '-', '') LIKE '%5w30%');`;

/** Thin wrapper over @capacitor-community/sqlite: native SQLite on Android, jeep-sqlite (sql.js + IndexedDB) in the browser. */
@Injectable({ providedIn: 'root' })
export class DbService {
  private readonly sqlite = new SQLiteConnection(CapacitorSQLite);
  private readonly web = Capacitor.getPlatform() === 'web';
  private db!: SQLiteDBConnection;
  /** Emits after every write made by the app (not by sync itself), so sync can upload it. */
  readonly changes = new Subject<void>();
  /** Where the data lives, shown on the export page. */
  storageNote = 'Baza SQLite w pamięci telefonu.';

  async init(): Promise<void> {
    if (this.web) {
      defineJeepSqlite(window);
      const jeep = document.createElement('jeep-sqlite');
      // Relative to <base href> so the app also works under a sub-path (GitHub Pages: /tankopis/).
      jeep.setAttribute('wasmpath', new URL('assets', document.baseURI).pathname.replace(/\/$/, ''));
      document.body.appendChild(jeep);
      await customElements.whenDefined('jeep-sqlite');
      await this.sqlite.initWebStore();
      // Without this the browser may evict IndexedDB under storage pressure ("best-effort" storage).
      const persisted = await navigator.storage?.persist?.().catch(() => false);
      this.storageNote = `Ta przeglądarka, adres ${location.origin} (IndexedDB). Trwały zapis: ${persisted ? 'tak' : 'nie'}. `
        + 'Inna przeglądarka, inny port lub tryb incognito widzi osobne, puste dane.';
    }
    const exists = (await this.sqlite.checkConnectionsConsistency()).result && (await this.sqlite.isConnection(DB_NAME, false)).result;
    this.db = exists
      ? await this.sqlite.retrieveConnection(DB_NAME, false)
      : await this.sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
    await this.db.open();
    await this.db.execute('PRAGMA foreign_keys = ON;', false);
    await this.db.execute(SCHEMA);
    await this.addMissingEventTypes();
    await this.persist();
  }

  /**
   * SQLite cannot change a CHECK constraint, so when EVENT_TYPES gained a type the event table is rebuilt
   * (SQLite's documented 12-step procedure; foreign keys off so dropping the old table does not cascade to fuel entries).
   */
  private async addMissingEventTypes(): Promise<void> {
    const [table] = await this.query<{ sql: string }>(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'event'`);
    if (EVENT_TYPES.every(t => table.sql.includes(`'${t}'`))) return;
    await this.db.execute('PRAGMA foreign_keys = OFF;', false);
    try {
      await this.db.execute(`
        DROP TABLE IF EXISTS event_new;
        ${EVENT_TABLE('event_new')}
        INSERT INTO event_new (id, vehicleId, type, date, odometer, cost, note) SELECT id, vehicleId, type, date, odometer, cost, note FROM event;
        DROP TABLE event;
        ALTER TABLE event_new RENAME TO event;
        CREATE INDEX IF NOT EXISTS ix_event_vehicle_date ON event(vehicleId, date);
        ${table.sql.includes("'OIL_CHANGE'") ? '' : OIL_CHANGE_FROM_SERVICE}`);
    } finally {
      await this.db.execute('PRAGMA foreign_keys = ON;', false);
    }
  }

  async query<T>(sql: string, values: unknown[] = []): Promise<T[]> {
    return ((await this.db.query(sql, values)).values ?? []) as T[];
  }

  async run(sql: string, values: unknown[] = []): Promise<void> {
    await this.db.run(sql, values);
    await this.persist();
    this.changes.next();
  }

  /** Runs all statements in one transaction. */
  async runSet(set: capSQLiteSet[], notify = true): Promise<void> {
    if (!set.length) return;
    await this.db.executeSet(set);
    await this.persist();
    if (notify) this.changes.next();
  }

  // The web store lives in memory until flushed to IndexedDB.
  private persist(): Promise<void> {
    return this.web ? this.sqlite.saveToStore(DB_NAME) : Promise.resolve();
  }
}
