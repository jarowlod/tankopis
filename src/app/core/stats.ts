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

  const fuel = items
    .filter(e => e.type === 'FUEL' && e.liters != null)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.odometer ?? 0) - (b.odometer ?? 0));

  // Liters poured after one full tank, up to and including the next full tank, burned the distance between them.
  let lastFullOdo: number | null = null;
  let pending = 0;
  let measuredKm = 0;
  let measuredLiters = 0;
  for (const f of fuel) {
    pending += f.liters!;
    if (!f.fullTank || f.odometer == null) continue;
    if (lastFullOdo != null && f.odometer > lastFullOdo) {
      measuredKm += f.odometer - lastFullOdo;
      measuredLiters += pending;
    }
    lastFullOdo = f.odometer;
    pending = 0;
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
