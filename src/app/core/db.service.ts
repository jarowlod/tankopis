import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, capSQLiteSet, SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import { defineCustomElements as defineJeepSqlite } from 'jeep-sqlite/loader';
import { EVENT_TYPES } from './models';

const DB_NAME = 'tankopis';

// shortcut: schema is CREATE IF NOT EXISTS only; add PRAGMA user_version migrations before the first schema change after release.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS vehicle (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, make TEXT, model TEXT, plate TEXT, fuelType TEXT, createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS event (
  id TEXT PRIMARY KEY,
  vehicleId TEXT NOT NULL REFERENCES vehicle(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN (${EVENT_TYPES.map(t => `'${t}'`).join(',')})),
  date TEXT NOT NULL, odometer REAL, cost REAL, note TEXT
);
CREATE INDEX IF NOT EXISTS ix_event_vehicle_date ON event(vehicleId, date);
CREATE TABLE IF NOT EXISTS fuel_entry (
  eventId TEXT PRIMARY KEY REFERENCES event(id) ON DELETE CASCADE,
  liters REAL NOT NULL, pricePerLiter REAL, fullTank INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS reminder (
  id TEXT PRIMARY KEY,
  vehicleId TEXT NOT NULL REFERENCES vehicle(id) ON DELETE CASCADE,
  title TEXT NOT NULL, dueDate TEXT, dueOdometer REAL, done INTEGER NOT NULL DEFAULT 0
);`;

/** Thin wrapper over @capacitor-community/sqlite: native SQLite on Android, jeep-sqlite (sql.js + IndexedDB) in the browser. */
@Injectable({ providedIn: 'root' })
export class DbService {
  private readonly sqlite = new SQLiteConnection(CapacitorSQLite);
  private readonly web = Capacitor.getPlatform() === 'web';
  private db!: SQLiteDBConnection;
  /** Where the data lives, shown on the export page. */
  storageNote = 'Baza SQLite w pamięci telefonu.';

  async init(): Promise<void> {
    if (this.web) {
      defineJeepSqlite(window);
      document.body.appendChild(document.createElement('jeep-sqlite'));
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
    await this.persist();
  }

  async query<T>(sql: string, values: unknown[] = []): Promise<T[]> {
    return ((await this.db.query(sql, values)).values ?? []) as T[];
  }

  async run(sql: string, values: unknown[] = []): Promise<void> {
    await this.db.run(sql, values);
    await this.persist();
  }

  /** Runs all statements in one transaction. */
  async runSet(set: capSQLiteSet[]): Promise<void> {
    if (!set.length) return;
    await this.db.executeSet(set);
    await this.persist();
  }

  // The web store lives in memory until flushed to IndexedDB.
  private persist(): Promise<void> {
    return this.web ? this.sqlite.saveToStore(DB_NAME) : Promise.resolve();
  }
}
