import { EventType, TimelineItem } from './models';

export interface VehicleStats {
  totalCost: number;
  fuelCost: number;
  liters: number;
  fillUps: number;
  /** l/100 km, full-tank to full-tank method; null without two full fill-ups. */
  avgConsumption: number | null;
  distance: number | null;
  costPer100km: number | null;
  costByType: Partial<Record<EventType, number>>;
}

export function computeStats(items: TimelineItem[]): VehicleStats {
  const costByType: Partial<Record<EventType, number>> = {};
  let totalCost = 0;
  for (const e of items) {
    totalCost += e.cost ?? 0;
    costByType[e.type] = (costByType[e.type] ?? 0) + (e.cost ?? 0);
  }

  const fuel = items.filter(e => e.type === 'FUEL' && e.liters != null);
  let measuredKm = 0;
  let measuredLiters = 0;
  for (const seg of fullTankSegments(items).values()) {
    measuredKm += seg.km;
    measuredLiters += seg.liters;
  }

  const odos = items.map(e => e.odometer).filter((o): o is number => o != null);
  const distance = odos.length > 1 ? Math.max(...odos) - Math.min(...odos) : null;

  return {
    totalCost,
    fuelCost: costByType.FUEL ?? 0,
    liters: fuel.reduce((s, f) => s + f.liters!, 0),
    fillUps: fuel.length,
    avgConsumption: measuredKm > 0 ? (measuredLiters / measuredKm) * 100 : null,
    distance,
    costPer100km: distance ? (totalCost / distance) * 100 : null,
    costByType,
  };
}

/**
 * Full-tank to full-tank segments, keyed by the closing fill-up's event id.
 * Liters poured after one full tank, up to and including the next full tank, burned the distance between them.
 */
export function fullTankSegments(items: TimelineItem[]): Map<string, { km: number; liters: number; consumption: number }> {
  const fuel = items
    .filter(e => e.type === 'FUEL' && e.liters != null)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.odometer ?? 0) - (b.odometer ?? 0));
  const out = new Map<string, { km: number; liters: number; consumption: number }>();
  let lastFullOdo: number | null = null;
  let pending = 0;
  for (const f of fuel) {
    pending += f.liters!;
    if (!f.fullTank || f.odometer == null) continue;
    if (lastFullOdo != null && f.odometer > lastFullOdo) {
      const km = f.odometer - lastFullOdo;
      out.set(f.id, { km, liters: pending, consumption: (pending / km) * 100 });
    }
    lastFullOdo = f.odometer;
    pending = 0;
  }
  return out;
}

export interface YearCost {
  year: string;
  km: number;
  cost: number;
  fuelCost: number;
  /** zł/km for all costs; null when no km were driven that year. */
  perKm: number | null;
  fuelPerKm: number | null;
  /** Change of perKm against the previous year, as a fraction (0.1 = +10%). */
  change: number | null;
}

/** Year-by-year cost per km. kmByYear: km driven per year (e.g. from distanceByPeriod). */
export function costPerKmByYear(items: TimelineItem[], kmByYear: { label: string; value: number }[]): YearCost[] {
  const km = new Map(kmByYear.map(b => [b.label, b.value]));
  const years = new Set([...km.keys(), ...items.map(e => e.date.slice(0, 4))]);
  let prev: number | null = null;
  return [...years].sort().map(year => {
    const inYear = items.filter(e => e.date.startsWith(year));
    const cost = inYear.reduce((s, e) => s + (e.cost ?? 0), 0);
    const fuelCost = inYear.filter(e => e.type === 'FUEL').reduce((s, e) => s + (e.cost ?? 0), 0);
    const k = km.get(year) ?? 0;
    const perKm = k > 0 ? cost / k : null;
    const change = perKm != null && prev ? perKm / prev - 1 : null;
    prev = perKm;
    return { year, km: k, cost, fuelCost, perKm, fuelPerKm: k > 0 ? fuelCost / k : null, change };
  });
}
