import { EventType, FuelEntry, Vehicle, VehicleEvent } from './models';

/**
 * Import of a backup from the "Moje auto" app (.dat = ZIP with data/vehicles.json and data/<vehicleId>/events.json).
 * The app's own UUIDs are kept as ids, so importing the same file twice adds nothing new (INSERT OR IGNORE).
 */
export interface MojeautoImport {
  vehicles: Vehicle[];
  events: VehicleEvent[];
  fuel: FuelEntry[];
  skipped: number;
}

// Mojeauto event kinds: 0 refuel, 1 expense, 2 service. Other kinds (e.g. income) are skipped.
// Service cost types guessed from real data: 18 = oil change, 46 = technical inspection (98 zł), 28 = tyre change. shortcut: the
// file has only numeric ids, not names; add more ids here when a file shows them.
const SERVICE_TYPES: Record<string, EventType> = { '18': 'OIL_CHANGE', '46': 'INSPECTION', '28': 'TIRES' };

interface MaVehicle { id: string; name?: string; make?: string; model?: string; deleted?: boolean }
interface MaEvent {
  id: string; vehicleId: string; deleted?: boolean; eventTypeId: number; dateTime: string;
  location?: string; odometer?: number | null; totalCost?: number | null; notes?: string;
  refuel?: { amount?: number | null; unitPrice?: number | null; tankLevelAfter?: number | null };
  costs?: { costTypeId: string; sum: number }[];
}

export async function readMojeauto(file: Blob): Promise<MojeautoImport> {
  return parseMojeauto(await unzipJson(await file.arrayBuffer()));
}

export function parseMojeauto(files: Map<string, unknown>): MojeautoImport {
  const ma = files.get('data/vehicles.json');
  if (!Array.isArray(ma)) throw new Error('To nie jest kopia z aplikacji Moje auto (brak data/vehicles.json)');
  const out: MojeautoImport = { vehicles: [], events: [], fuel: [], skipped: 0 };

  for (const v of (ma as MaVehicle[]).filter(v => !v.deleted && typeof v.id === 'string')) {
    out.vehicles.push({
      id: v.id, name: v.name?.trim() || [v.make, v.model].filter(Boolean).join(' ') || 'Pojazd',
      make: v.make?.trim() || null, model: v.model?.trim() || null, plate: null, fuelType: null, createdAt: new Date().toISOString(),
    });
    const events = files.get(`data/${v.id}/events.json`);
    for (const e of (Array.isArray(events) ? events : []) as MaEvent[]) {
      const type = mapType(e);
      const date = localDate(e.dateTime);
      if (e.deleted || !type || !date || typeof e.id !== 'string') {
        out.skipped++;
        continue;
      }
      const note = [e.location?.trim(), e.notes?.trim()].filter(Boolean).join(' · ') || null;
      // 0 km in Mojeauto means "not entered".
      out.events.push({ id: e.id, vehicleId: v.id, type, date, odometer: e.odometer || null, cost: e.totalCost ?? null, note });
      if (type === 'FUEL' && e.refuel?.amount) {
        out.fuel.push({ eventId: e.id, liters: e.refuel.amount, pricePerLiter: e.refuel.unitPrice ?? null, fullTank: e.refuel.tankLevelAfter === 100 ? 1 : 0 });
      }
    }
  }
  return out;
}

function mapType(e: MaEvent): EventType | null {
  if (e.eventTypeId === 0) return 'FUEL';
  if (e.eventTypeId === 1) return 'OTHER';
  if (e.eventTypeId === 2) return SERVICE_TYPES[e.costs?.[0]?.costTypeId ?? ''] ?? 'SERVICE';
  return null;
}

/** "2023-10-29T23:00:00.000Z" -> local calendar day (2023-10-30 in Poland); strings without zone are already local. */
function localDate(s: string): string | null {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Reads the *.json entries of a ZIP via its central directory (sizes in local headers may be 0 with data descriptors). */
async function unzipJson(buf: ArrayBuffer): Promise<Map<string, unknown>> {
  const view = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Plik nie jest archiwum ZIP');
  const files = new Map<string, unknown>();
  let p = view.getUint32(eocd + 16, true);
  for (let n = view.getUint16(eocd + 10, true); n > 0; n--) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('Uszkodzone archiwum ZIP');
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen));
    p += 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
    if (!name.endsWith('.json')) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = new Uint8Array(buf, start, size);
    if (method !== 0 && method !== 8) throw new Error(`Nieobsługiwana kompresja ZIP (${method})`);
    const bytes = method === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    files.set(name, JSON.parse(new TextDecoder().decode(bytes)));
  }
  return files;
}
