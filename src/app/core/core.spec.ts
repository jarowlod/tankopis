import { csvToRecords, eventsToCsv, parseBackup, parseCsv } from './csv';
import { TimelineItem, Vehicle } from './models';
import { computeStats, fullTankSegments } from './stats';

const ev = (p: Partial<TimelineItem>): TimelineItem =>
  ({ id: crypto.randomUUID(), vehicleId: 'v1', type: 'FUEL', date: '2026-01-01', odometer: null, cost: null, note: null, ...p }) as TimelineItem;

describe('computeStats', () => {
  it('liczy spalanie od pełna do pełna, z dolewką pomiędzy', () => {
    const s = computeStats([
      ev({ date: '2026-01-01', odometer: 1000, liters: 40, fullTank: 1, cost: 240 }), // baseline, not counted
      ev({ date: '2026-01-10', odometer: 1300, liters: 10, fullTank: 0, cost: 60 }),
      ev({ date: '2026-01-20', odometer: 1500, liters: 20, fullTank: 1, cost: 120 }),
      ev({ type: 'SERVICE', date: '2026-01-25', odometer: 1500, cost: 500 }),
    ]);
    expect(s.avgConsumption).toBeCloseTo(6, 5); // 30 l / 500 km
    expect(s.distance).toBe(500);
    expect(s.totalCost).toBe(920);
    expect(s.costByType.FUEL).toBe(420);
    expect(s.fillUps).toBe(3);
  });

  it('podaje spalanie przy tankowaniu zamykającym odcinek', () => {
    const close = ev({ date: '2026-01-20', odometer: 1500, liters: 20, fullTank: 1 });
    const seg = fullTankSegments([ev({ date: '2026-01-01', odometer: 1000, liters: 40, fullTank: 1 }),
      ev({ date: '2026-01-10', odometer: 1300, liters: 10, fullTank: 0 }), close]);
    expect(seg.size).toBe(1);
    expect(seg.get(close.id)!.consumption).toBeCloseTo(6, 5);
  });

  it('bez dwóch pełnych tankowań nie zgaduje spalania', () => {
    expect(computeStats([ev({ odometer: 100, liters: 30, fullTank: 1 })]).avgConsumption).toBeNull();
  });
});

describe('CSV', () => {
  const vehicles: Vehicle[] = [{ id: 'v1', name: 'Octavia', make: null, model: null, plate: null, fuelType: null, createdAt: '' }];

  it('eksport i ponowny import dają te same dane', () => {
    const csv = eventsToCsv(vehicles, [ev({ odometer: 1200, liters: 40.5, pricePerLiter: 6.19, fullTank: 0, cost: 250.7, note: 'Orlen; "A2"\nwiersz 2' })]);
    const r = csvToRecords(csv, vehicles);
    expect(r.skipped).toEqual([]);
    expect(r.vehicles).toEqual([]);
    expect(r.events[0]).toEqual(jasmine.objectContaining({ vehicleId: 'v1', type: 'FUEL', odometer: 1200, cost: 250.7, note: 'Orlen; "A2"\nwiersz 2' }));
    expect(r.fuel[0]).toEqual(jasmine.objectContaining({ liters: 40.5, pricePerLiter: 6.19, fullTank: 0 }));
  });

  it('przecinek jako separator, przecinek dziesiętny w ";", nowe pojazdy, złe wiersze pomijane', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
    const r = csvToRecords('vehicle;type;date;liters;cost\nFiat;fuel;2026-02-01;30,5;180\nFiat;XXX;2026-02-02;;\nFiat;SERVICE;02.03.2026;;\n', vehicles);
    expect(r.vehicles.length).toBe(1);
    expect(r.events.length).toBe(1);
    expect(r.fuel[0].liters).toBe(30.5);
    expect(r.skipped).toEqual([3, 4]);
  });

  it('odrzuca obcy JSON', () => {
    expect(() => parseBackup('{"foo":1}')).toThrowError(/kopia/);
  });
});

import { solveFuel } from './fuel-calc';

describe('solveFuel', () => {
  it('wylicza trzecią wartość z dwóch ostatnio wpisanych', () => {
    expect(solveFuel({ liters: 40, pricePerLiter: 6.19, cost: null }, ['liters', 'pricePerLiter'])).toEqual({ field: 'cost', value: 247.6 });
    expect(solveFuel({ liters: null, pricePerLiter: 6.2, cost: 248 }, ['cost', 'pricePerLiter'])).toEqual({ field: 'liters', value: 40 });
    expect(solveFuel({ liters: 40, pricePerLiter: 9, cost: 250 }, ['pricePerLiter', 'liters', 'cost'])).toEqual({ field: 'pricePerLiter', value: 6.25 });
  });

  it('nie zgaduje bez dwóch wartości i nie dzieli przez zero', () => {
    expect(solveFuel({ liters: 40, pricePerLiter: null, cost: null }, ['liters'])).toBeNull();
    expect(solveFuel({ liters: 40, pricePerLiter: null, cost: 100 }, ['liters', 'pricePerLiter'])).toBeNull();
    expect(solveFuel({ liters: null, pricePerLiter: 0, cost: 100 }, ['cost', 'pricePerLiter'])).toBeNull();
  });
});

import { brandLogo, initials } from './brands';

describe('brandLogo', () => {
  it('rozpoznaje marki mimo wielkości liter, polskich znaków i skrótów', () => {
    expect(brandLogo('Škoda')).toBe('brands/skoda.png');
    expect(brandLogo('VW')).toBe('brands/volkswagen.png');
    expect(brandLogo('Mercedes Benz')).toBe('brands/mercedes-benz.png');
    expect(brandLogo('alfa romeo')).toBe('brands/alfa-romeo.png');
    expect(brandLogo('Polonez')).toBeNull();
    expect(brandLogo('')).toBeNull();
    expect(initials('moje auto')).toBe('MA');
  });
});
