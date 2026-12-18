import { Vehicle, VehicleEvent } from './models';
import { diffData, diffSize, emptyData, hashData, hashRow, mergeData, SyncData } from './sync-merge';

const veh = (id: string, name = id): Vehicle =>
  ({ id, name, make: null, model: null, plate: null, fuelType: null, createdAt: '2026-01-01T00:00:00Z' });
const evt = (id: string, vehicleId: string, cost: number | null = null): VehicleEvent =>
  ({ id, vehicleId, type: 'FUEL', date: '2026-01-01', odometer: null, cost, note: null });
const data = (p: Partial<SyncData>): SyncData => ({ ...emptyData(), ...p });
const ids = (rows: { id: string }[]) => rows.map(r => r.id).sort();

describe('mergeData', () => {
  const base = data({ vehicles: [veh('a')], events: [evt('e1', 'a', 100), evt('e2', 'a', 200)] });
  const baseHashes = hashData(base);

  it('pierwsza synchronizacja łączy oba zbiory', () => {
    const r = mergeData(data({ vehicles: [veh('a')] }), data({ vehicles: [veh('b')] }), null);
    expect(ids(r.data.vehicles)).toEqual(['a', 'b']);
  });

  it('bierze zmianę z tej strony, która ją zrobiła', () => {
    const local = data({ ...base, events: [evt('e1', 'a', 150), evt('e2', 'a', 200)] });
    const remote = data({ ...base, events: [evt('e1', 'a', 100), evt('e2', 'a', 250)] });
    const r = mergeData(local, remote, baseHashes);
    expect(r.data.events.map(e => e.cost).sort()).toEqual([150, 250]);
    expect(r.conflicts).toBe(0);
  });

  it('usunięcie po jednej stronie usuwa wpis, nowe wpisy z obu stron zostają', () => {
    const local = data({ vehicles: [veh('a')], events: [evt('e1', 'a', 100), evt('e3', 'a')] }); // e2 usunięte tutaj
    const remote = data({ vehicles: [veh('a')], events: [evt('e2', 'a', 200), evt('e4', 'a')] }); // e1 usunięte tam
    expect(ids(mergeData(local, remote, baseHashes).data.events)).toEqual(['e3', 'e4']);
  });

  it('edycja wygrywa z usunięciem po drugiej stronie', () => {
    const local = data({ vehicles: [veh('a')], events: [evt('e1', 'a', 999), evt('e2', 'a', 200)] });
    const remote = data({ vehicles: [veh('a')], events: [evt('e2', 'a', 200)] });
    expect(ids(mergeData(local, remote, baseHashes).data.events)).toEqual(['e1', 'e2']);
  });

  it('konflikt: zostaje wersja z tego urządzenia', () => {
    const local = data({ ...base, vehicles: [veh('a', 'Octavia')] });
    const remote = data({ ...base, vehicles: [veh('a', 'Fabia')] });
    const r = mergeData(local, remote, baseHashes);
    expect(r.data.vehicles[0].name).toBe('Octavia');
    expect(r.conflicts).toBe(1);
  });

  it('usunięty pojazd zabiera swoje zdarzenia, także dodane na drugim urządzeniu', () => {
    const local = data({});
    const remote = data({ ...base, events: [...base.events, evt('e5', 'a')], fuelEntries: [{ eventId: 'e5', liters: 40, pricePerLiter: null, fullTank: 1 }] });
    const r = mergeData(local, remote, baseHashes);
    expect(r.data.vehicles).toEqual([]);
    expect(r.data.events).toEqual([]);
    expect(r.data.fuelEntries).toEqual([]);
  });
});

describe('diffData / hashRow', () => {
  it('null i brak pola to to samo', () => {
    expect(hashRow({ a: 1, b: null })).toBe(hashRow({ a: 1 }));
    expect(hashRow({ a: 1 })).not.toBe(hashRow({ a: 2 }));
  });

  it('wylicza tylko zmienione i usunięte wiersze', () => {
    const from = data({ vehicles: [veh('a'), veh('b')] });
    const to = data({ vehicles: [veh('a'), veh('c')] });
    const d = diffData(from, to);
    expect(ids(d.upsert.vehicles)).toEqual(['c']);
    expect(d.remove.vehicles).toEqual(['b']);
    expect(diffSize(diffData(from, from))).toBe(0);
  });
});
