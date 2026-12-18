import { inject, Injectable, signal } from '@angular/core';
import { capSQLiteSet } from '@capacitor-community/sqlite';
import { DbService } from './db.service';
import { SYNC_TABLES, SyncData, SyncDiff, SyncTable } from './sync-merge';
import { Attachment, Backup, FuelEntry, Reminder, TimelineItem, Vehicle, VehicleEvent } from './models';

const TIMELINE_SQL = `SELECT e.*, f.liters, f.pricePerLiter, f.fullTank,
  (SELECT COUNT(*) FROM attachment a WHERE a.eventId = e.id) AS photos
  FROM event e LEFT JOIN fuel_entry f ON f.eventId = e.id`;

export type NewEvent = Omit<VehicleEvent, 'id'>;
export type NewFuel = Omit<FuelEntry, 'eventId'>;
/** Photos added and removed in the form, saved together with the event. */
export interface PhotoChanges {
  add: Omit<Attachment, 'eventId'>[];
  remove: string[];
}
const NO_PHOTOS: PhotoChanges = { add: [], remove: [] };

/** App data access. Vehicles are kept in a signal; per-vehicle data is loaded on demand. */
@Injectable({ providedIn: 'root' })
export class RepoService {
  private readonly db = inject(DbService);
  readonly vehicles = signal<Vehicle[]>([]);
  /** Bumped when sync brought changes from another device; pages showing per-vehicle data reload on it. */
  readonly dataVersion = signal(0);

  async loadVehicles(): Promise<void> {
    this.vehicles.set(await this.db.query<Vehicle>('SELECT * FROM vehicle ORDER BY name COLLATE NOCASE'));
  }

  async addVehicle(v: Omit<Vehicle, 'id' | 'createdAt'>): Promise<Vehicle> {
    const row: Vehicle = { ...v, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    await this.db.runSet([insert('vehicle', row)]);
    await this.loadVehicles();
    return row;
  }

  async updateVehicle(v: Vehicle): Promise<void> {
    await this.db.run('UPDATE vehicle SET name = ?, make = ?, model = ?, plate = ?, fuelType = ? WHERE id = ?',
      [v.name, v.make, v.model, v.plate, v.fuelType, v.id]);
    await this.loadVehicles();
  }

  async deleteVehicle(id: string): Promise<void> {
    await this.db.run('DELETE FROM vehicle WHERE id = ?', [id]);
    await this.loadVehicles();
  }

  timeline(vehicleId: string): Promise<TimelineItem[]> {
    return this.db.query<TimelineItem>(`${TIMELINE_SQL} WHERE e.vehicleId = ? ORDER BY e.date DESC, e.odometer DESC`, [vehicleId]);
  }

  /** Latest event of the type; when editing, the latest one before the edited event. */
  async lastEvent(vehicleId: string, type: string, before?: VehicleEvent): Promise<TimelineItem | null> {
    const rows = await this.db.query<TimelineItem>(
      `${TIMELINE_SQL} WHERE e.vehicleId = ? AND e.type = ? AND e.id != ? AND e.date <= ?
       ORDER BY e.date DESC, e.odometer DESC LIMIT 1`,
      [vehicleId, type, before?.id ?? '', before?.date ?? '9999-12-31']);
    return rows[0] ?? null;
  }

  async getEvent(id: string): Promise<TimelineItem | null> {
    return (await this.db.query<TimelineItem>(`${TIMELINE_SQL} WHERE e.id = ?`, [id]))[0] ?? null;
  }

  /** Replaces the event's fields and its fuel entry (dropped when the type is no longer FUEL). */
  attachments(eventId: string): Promise<Attachment[]> {
    return this.db.query<Attachment>('SELECT * FROM attachment WHERE eventId = ? ORDER BY createdAt', [eventId]);
  }

  async updateEvent(id: string, e: NewEvent, fuel?: NewFuel, photos = NO_PHOTOS): Promise<void> {
    const set: capSQLiteSet[] = [
      { statement: 'UPDATE event SET type = ?, date = ?, odometer = ?, cost = ?, note = ? WHERE id = ?',
        values: [e.type, e.date, e.odometer, e.cost, e.note, id] },
      { statement: 'DELETE FROM fuel_entry WHERE eventId = ?', values: [id] },
    ];
    if (e.type === 'FUEL' && fuel) set.push(insert('fuel_entry', { ...fuel, eventId: id }));
    await this.db.runSet([...set, ...photoSet(id, photos)]);
  }

  async addEvent(e: NewEvent, fuel?: NewFuel, photos = NO_PHOTOS): Promise<void> {
    const id = crypto.randomUUID();
    const set = [insert('event', { ...e, id })];
    if (e.type === 'FUEL' && fuel) set.push(insert('fuel_entry', { ...fuel, eventId: id }));
    await this.db.runSet([...set, ...photoSet(id, photos)]);
  }

  deleteEvent(id: string): Promise<void> {
    return this.db.run('DELETE FROM event WHERE id = ?', [id]);
  }

  async exportAll(): Promise<Backup> {
    const [vehicles, events, fuelEntries, reminders, attachments] = await Promise.all([
      this.db.query<Vehicle>('SELECT * FROM vehicle'),
      this.db.query<VehicleEvent>('SELECT * FROM event ORDER BY date'),
      this.db.query<FuelEntry>('SELECT * FROM fuel_entry'),
      this.db.query<Reminder>('SELECT * FROM reminder'),
      this.db.query<Attachment>('SELECT * FROM attachment'),
    ]);
    return { app: 'tankopis', version: 1, exportedAt: new Date().toISOString(), vehicles, events, fuelEntries, reminders, attachments };
  }

  /** Replaces all data with the backup, in one transaction. */
  async replaceAll(b: Backup): Promise<void> {
    await this.db.runSet([
      ...(['attachment', 'fuel_entry', 'reminder', 'event', 'vehicle'] as const).map(t => ({ statement: `DELETE FROM ${t}`, values: [] })),
      ...b.vehicles.map(r => insert('vehicle', r)),
      ...b.events.map(r => insert('event', r)),
      ...b.fuelEntries.map(r => insert('fuel_entry', r)),
      ...b.reminders.map(r => insert('reminder', r)),
      ...(Array.isArray(b.attachments) ? b.attachments : []).map(r => insert('attachment', r)),
    ]);
    await this.loadVehicles();
  }

  /** All synchronized rows; photos without their image data. */
  async syncData(): Promise<SyncData> {
    const [vehicles, events, fuelEntries, reminders, attachments] = await Promise.all([
      this.db.query<Vehicle>('SELECT * FROM vehicle'),
      this.db.query<VehicleEvent>('SELECT * FROM event'),
      this.db.query<FuelEntry>('SELECT * FROM fuel_entry'),
      this.db.query<Reminder>('SELECT * FROM reminder'),
      this.db.query<Omit<Attachment, 'data'>>('SELECT id, eventId, kind, mime, createdAt FROM attachment'),
    ]);
    return { vehicles, events, fuelEntries, reminders, attachments };
  }

  async attachmentData(id: string): Promise<string | null> {
    return (await this.db.query<{ data: string }>('SELECT data FROM attachment WHERE id = ?', [id]))[0]?.data ?? null;
  }

  /**
   * Applies changes that came from sync, in one transaction and without triggering another upload.
   * Deletes go children first, writes parents first; UPDATE + INSERT OR IGNORE instead of INSERT OR REPLACE,
   * because REPLACE deletes the old row and ON DELETE CASCADE would take its children with it.
   */
  async applySync(diff: SyncDiff, photos: Map<string, string>): Promise<void> {
    const set: capSQLiteSet[] = [];
    for (const t of [...SYNC_TABLES].reverse()) {
      const { table, key } = SYNC_SQL[t];
      for (const k of diff.remove[t]) set.push({ statement: `DELETE FROM ${table} WHERE ${key} = ?`, values: [k] });
    }
    for (const t of SYNC_TABLES) {
      const { table, key } = SYNC_SQL[t];
      for (const row of diff.upsert[t] as object[]) {
        const r = t === 'attachments' ? { ...row, data: photos.get((row as Attachment).id) } : row;
        const cols = COLUMNS[table].filter(c => c !== key && !(t === 'attachments' && c === 'data'));
        set.push({
          statement: `UPDATE ${table} SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE ${key} = ?`,
          values: [...cols.map(c => (r as Record<string, unknown>)[c] ?? null), (r as Record<string, unknown>)[key]],
        });
        set.push(insert(table, r, true));
      }
    }
    await this.db.runSet(set, false);
    await this.loadVehicles();
    this.dataVersion.update(v => v + 1);
  }

  /** Appends rows (CSV, Mojeauto) in one transaction; rows whose id already exists are left as they are. */
  async appendAll(vehicles: Vehicle[], events: VehicleEvent[], fuel: FuelEntry[]): Promise<void> {
    await this.db.runSet([
      ...vehicles.map(r => insert('vehicle', r, true)),
      ...events.map(r => insert('event', r, true)),
      ...fuel.map(r => insert('fuel_entry', r, true)),
    ]);
    await this.loadVehicles();
  }
}

const COLUMNS = {
  vehicle: ['id', 'name', 'make', 'model', 'plate', 'fuelType', 'createdAt'],
  event: ['id', 'vehicleId', 'type', 'date', 'odometer', 'cost', 'note'],
  fuel_entry: ['eventId', 'liters', 'pricePerLiter', 'fullTank'],
  reminder: ['id', 'vehicleId', 'title', 'dueDate', 'dueOdometer', 'done'],
  attachment: ['id', 'eventId', 'kind', 'mime', 'data', 'createdAt'],
} as const;

const SYNC_SQL: Record<SyncTable, { table: keyof typeof COLUMNS; key: string }> = {
  vehicles: { table: 'vehicle', key: 'id' },
  events: { table: 'event', key: 'id' },
  fuelEntries: { table: 'fuel_entry', key: 'eventId' },
  reminders: { table: 'reminder', key: 'id' },
  attachments: { table: 'attachment', key: 'id' },
};

function photoSet(eventId: string, photos: PhotoChanges): capSQLiteSet[] {
  return [
    ...photos.remove.map(id => ({ statement: 'DELETE FROM attachment WHERE id = ? AND eventId = ?', values: [id, eventId] })),
    ...photos.add.map(a => insert('attachment', { ...a, eventId })),
  ];
}

// Fixed column list: imported JSON may carry any keys, so they never reach the SQL text.
function insert(table: keyof typeof COLUMNS, row: object, orIgnore = false): capSQLiteSet {
  const cols = COLUMNS[table];
  const r = row as Record<string, unknown>;
  return {
    statement: `INSERT${orIgnore ? ' OR IGNORE' : ''} INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    values: cols.map(c => r[c] ?? null),
  };
}
