export type FuelField = 'liters' | 'pricePerLiter' | 'cost';
export const FUEL_FIELDS: FuelField[] = ['liters', 'pricePerLiter', 'cost'];
const DECIMALS: Record<FuelField, number> = { liters: 2, pricePerLiter: 3, cost: 2 };

/**
 * cost = liters × price. From the two most recently edited fields (end of `recent`) computes the third.
 * Returns null when the two sources are missing or the division would be by zero.
 */
export function solveFuel(v: Record<FuelField, number | null>, recent: FuelField[]): { field: FuelField; value: number } | null {
  const [a, b] = recent.slice(-2);
  if (!a || !b || v[a] == null || v[b] == null) return null;
  const field = FUEL_FIELDS.find(f => f !== a && f !== b)!;
  const { liters: l, pricePerLiter: p, cost: c } = v as Record<FuelField, number>;
  let value: number;
  if (field === 'cost') value = l * p;
  else if (field === 'liters') { if (!p) return null; value = c / p; }
  else { if (!l) return null; value = c / l; }
  const k = 10 ** DECIMALS[field];
  return { field, value: Math.round(value * k) / k };
}
