import { Backup, EVENT_TYPES, EventType, FuelEntry, TimelineItem, Vehicle, VehicleEvent } from './models';

// ';' so Excel with Polish locale splits columns; numbers keep '.' and import accepts ',' too.
const SEP = ';';
export const CSV_HEADER = ['vehicle', 'type', 'date', 'odometer', 'cost', 'liters', 'pricePerLiter', 'fullTank', 'note'];

export function eventsToCsv(vehicles: Vehicle[], items: TimelineItem[]): string {
  const names = new Map(vehicles.map(v => [v.id, v.name]));
  const rows = items.map(e => [
    names.get(e.vehicleId) ?? '', e.type, e.date, e.odometer, e.cost, e.liters, e.pricePerLiter,
    e.type === 'FUEL' && e.liters != null ? (e.fullTank ? 1 : 0) : null, e.note,
  ]);
  return '﻿' + [CSV_HEADER, ...rows].map(r => r.map(cell).join(SEP)).join('\r\n') + '\r\n';
}

function cell(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[;,"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** RFC 4180-style parser; separator is detected from the header line (';' or ','). */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const sep = firstLine.includes(';') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(f => f.trim() !== ''));
}

export interface CsvImport {
  vehicles: Vehicle[];
  events: VehicleEvent[];
  fuel: FuelEntry[];
  skipped: number[]; // 1-based line numbers
}

/** Maps CSV rows to new records; unknown vehicle names become new vehicles. Invalid rows are skipped, not guessed. */
export function csvToRecords(text: string, existing: Vehicle[]): CsvImport {
  const [header, ...rows] = parseCsv(text);
  const idx = Object.fromEntries(CSV_HEADER.map(h => [h, header?.findIndex(c => c.trim() === h) ?? -1]));
  if (['vehicle', 'type', 'date'].some(h => idx[h] < 0)) throw new Error('Brak wymaganych kolumn: vehicle, type, date');

  const byName = new Map(existing.map(v => [v.name.trim().toLowerCase(), v.id]));
  const out: CsvImport = { vehicles: [], events: [], fuel: [], skipped: [] };
  rows.forEach((r, i) => {
    const get = (h: string) => (idx[h] >= 0 ? (r[idx[h]] ?? '').trim() : '');
    const name = get('vehicle');
    const type = get('type').toUpperCase() as EventType;
    const date = get('date');
    const nums = ['odometer', 'cost', 'liters', 'pricePerLiter'].map(h => num(get(h)));
    if (!name || !EVENT_TYPES.includes(type) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || nums.some(n => Number.isNaN(n))) {
      out.skipped.push(i + 2);
      return;
    }
    const [odometer, cost, liters, pricePerLiter] = nums;
    let vehicleId = byName.get(name.toLowerCase());
    if (!vehicleId) {
      vehicleId = crypto.randomUUID();
      byName.set(name.toLowerCase(), vehicleId);
      out.vehicles.push({ id: vehicleId, name, make: null, model: null, plate: null, fuelType: null, createdAt: new Date().toISOString() });
    }
    const id = crypto.randomUUID();
    out.events.push({ id, vehicleId, type, date, odometer, cost, note: get('note') || null });
    if (type === 'FUEL' && liters != null) out.fuel.push({ eventId: id, liters, pricePerLiter, fullTank: get('fullTank') === '0' ? 0 : 1 });
  });
  return out;
}

/** Empty -> null, unparsable -> NaN. */
function num(s: string): number | null {
  return s === '' ? null : Number(s.replace(/\s/g, '').replace(',', '.'));
}

export function parseBackup(text: string): Backup {
  const b = JSON.parse(text) as Backup;
  const arrays = [b?.vehicles, b?.events, b?.fuelEntries, b?.reminders];
  if (b?.app !== 'tankopis' || b.version !== 1 || !arrays.every(Array.isArray)) {
    throw new Error('To nie jest kopia zapasowa Tankopisu (v1)');
  }
  // Remaining checks (NOT NULL, CHECK on type, foreign keys) are enforced by SQLite inside the import transaction.
  return b;
}
