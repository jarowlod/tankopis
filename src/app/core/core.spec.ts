import { csvToRecords, eventsToCsv, parseBackup, parseCsv } from './csv';
import { TimelineItem, Vehicle } from './models';
import { computeStats, costPerKmByYear, fullTankSegments, lastYearCostPerKm } from './stats';

const ev = (p: Partial<TimelineItem>): TimelineItem =>
  ({ id: crypto.randomUUID(), vehicleId: 'v1', type: 'FUEL', date: '2026-01-01', odometer: null, cost: null, note: null, ...p }) as TimelineItem;

describe('costPerKmByYear', () => {
  it('liczy zł/km rok do roku i zmianę', () => {
    const r = costPerKmByYear(
      [
        ev({ date: '2025-03-01', cost: 1000 }),
        ev({ type: 'INSURANCE', date: '2025-06-01', cost: 1000 }),
        ev({ date: '2026-03-01', cost: 1500 }),
        ev({ date: '2027-01-01', cost: 100 }),
      ],
      [{ label: '2025', value: 10000 }, { label: '2026', value: 10000 }],
    );
    expect(r.map(y => y.year)).toEqual(['2025', '2026', '2027']);
    expect(r[0].perKm).toBeCloseTo(0.2, 5);
    expect(r[0].fuelPerKm).toBeCloseTo(0.1, 5);
    expect(r[1].change).toBeCloseTo(-0.25, 5);
    expect(r[2].perKm).toBeNull();
  });
});

describe('lastYearCostPerKm', () => {
  it('liczy z ostatnich 12 miesięcy, km interpolowane', () => {
    const readings = [{ date: '2025-01-01', value: 0 }, { date: '2026-01-01', value: 3650 }, { date: '2027-01-01', value: 7300 }];
    const r = lastYearCostPerKm(
      [ev({ date: '2025-06-01', cost: 999 }), ev({ date: '2026-03-01', cost: 300 }), ev({ type: 'TIRES', date: '2026-05-01', cost: 100 })],
      readings, new Date(2026, 6, 2),
    )!;
    expect(r.from).toBe('2025-07-02');
    expect(r.km).toBeCloseTo(3650, 0);
    expect(r.perKm).toBeCloseTo(400 / 3650, 4);
    expect(r.fuelPerKm).toBeCloseTo(300 / 3650, 4);
    expect(r.otherPerKm).toBeCloseTo(100 / 3650, 4);
  });
});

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

import { parseMojeauto } from './mojeauto';

describe('parseMojeauto', () => {
  const vid = '84092989-d512-4639-917a-fa7bd9c41f05';
  const files = new Map<string, unknown>([
    ['data/vehicles.json', [{ id: vid, name: 'Hyundai', make: 'TUCSON', model: '1.7', deleted: false }]],
    [`data/${vid}/events.json`, [
      { id: 'f1', vehicleId: vid, eventTypeId: 0, dateTime: '2023-12-06T18:32:00.000Z', location: 'Bp', odometer: 85900, totalCost: 340, notes: '',
        refuel: { amount: 50, unitPrice: 6.8, tankLevelAfter: 100 } },
      { id: 'f2', vehicleId: vid, eventTypeId: 0, dateTime: '2023-12-20T10:00:00.000Z', odometer: 86500, totalCost: 68, notes: '',
        refuel: { amount: 10, unitPrice: 6.8, tankLevelAfter: null } },
      { id: 's1', vehicleId: vid, eventTypeId: 2, dateTime: '2024-04-12T10:00:00.000Z', odometer: 88221, totalCost: 98, notes: '', costs: [{ costTypeId: '46', sum: 98 }] },
      { id: 's2', vehicleId: vid, eventTypeId: 2, dateTime: '2024-07-28T10:00:00.000Z', odometer: 0, totalCost: 89, notes: 'Filtr', costs: [{ costTypeId: '1', sum: 89 }] },
      { id: 'o1', vehicleId: vid, eventTypeId: 2, dateTime: '2024-10-20T10:00:00.000Z', odometer: 97838, totalCost: 196.41, notes: '', costs: [{ costTypeId: '18', sum: 196.41 }] },
      { id: 'x1', vehicleId: vid, eventTypeId: 1, dateTime: '2023-10-29T23:00:00.000Z', odometer: 0, totalCost: 3000, notes: '', costs: [] },
      { id: 'i1', vehicleId: vid, eventTypeId: 3, dateTime: '2024-01-01T10:00:00.000Z', totalCost: 10 },
      { id: 'd1', vehicleId: vid, eventTypeId: 0, deleted: true, dateTime: '2024-01-01T10:00:00.000Z' },
    ]],
  ]);

  it('mapuje pojazd, tankowania, serwisy i wydatki', () => {
    const r = parseMojeauto(files);
    expect(r.vehicles.map(v => [v.id, v.name, v.make])).toEqual([[vid, 'Hyundai', 'TUCSON']]);
    expect(r.events.map(e => [e.id, e.type])).toEqual([['f1', 'FUEL'], ['f2', 'FUEL'], ['s1', 'INSPECTION'], ['s2', 'SERVICE'], ['o1', 'OIL_CHANGE'], ['x1', 'OTHER']]);
    expect(r.events[0].note).toBe('Bp');
    expect(r.events[3].odometer).toBeNull();
    expect(r.fuel).toEqual([
      { eventId: 'f1', liters: 50, pricePerLiter: 6.8, fullTank: 1 },
      { eventId: 'f2', liters: 10, pricePerLiter: 6.8, fullTank: 0 },
    ]);
    expect(r.skipped).toBe(2);
  });

  it('odrzuca inne pliki', () => {
    expect(() => parseMojeauto(new Map())).toThrowError(/Moje auto/);
  });
});

import { movingAverage } from '../pages/date-chart.component';

describe('movingAverage', () => {
  it('uśrednia ostatnie n punktów, na początku mniej', () => {
    expect(movingAverage([2, 4, 6, 8], 2)).toEqual([2, 3, 5, 7]);
    expect(movingAverage([6, 6, 9], 5)).toEqual([6, 6, 7]);
  });
});

import { distanceByPeriod } from '../pages/bar-chart.component';

describe('distanceByPeriod', () => {
  const r = [
    { date: '2024-11-20', value: 1000 }, { date: '2025-01-10', value: 1500 },
    { date: '2025-01-30', value: 1800 }, { date: '2025-03-05', value: 2400 },
  ];
  const round = (bars: { label: string; value: number }[]) => bars.map(b => [b.label, Math.round(b.value)]);
  it('rozkłada km między odczytami równo na dni i miesiące', () => {
    expect(round(distanceByPeriod(r, 'month'))).toEqual([
      ['2024-11', 108], ['2024-12', 304], ['2025-01', 424], ['2025-02', 494], ['2025-03', 71],
    ]);
  });
  it('sumuje km w latach; jeden odczyt to brak danych', () => {
    expect(round(distanceByPeriod(r, 'year'))).toEqual([['2024', 412], ['2025', 988]]);
    expect(distanceByPeriod(r.slice(0, 1), 'year')).toEqual([]);
  });
});

import { parseOdometer, parseReceipt } from './ocr';

describe('parseReceipt', () => {
  it('czyta paragon ze stacji: litry x cena i sumę', () => {
    const text = 'ORLEN S.A.\nPARAGON FISKALNY\nPB95 DYS.3   40,31 l x 6,49   261,61 A\nSPRZEDAZ OPODATK. A 261,61\nSUMA PLN   261,61\n';
    expect(parseReceipt(text)).toEqual({ cost: 261.61, liters: 40.31, pricePerLiter: 6.49 });
  });
  it('czyta fakturę z ilością i ceną za litr', () => {
    const text = 'Faktura VAT\nOlej napędowy  Ilość 45,120 L\nCena 6,89 zł/l\nRazem do zapłaty:\n310,88 zł';
    expect(parseReceipt(text)).toEqual({ cost: 310.88, liters: 45.12, pricePerLiter: 6.89 });
  });
  it('znosi "l" odczytane jako 1 (prawdziwy wynik OCR)', () => {
    const text = 'PB95 DYS.3\n\n40,31 1 x 6,49 261,61 A\nSPRZEDAZ OPODATK. A 261,61\nSUMA PLN 261,61\n';
    expect(parseReceipt(text)).toEqual({ cost: 261.61, liters: 40.31, pricePerLiter: 6.49 });
  });
  it('bez sumy nic nie zmyśla', () => {
    expect(parseReceipt('Dziękujemy za zakupy')).toEqual({});
  });
});

describe('parseOdometer', () => {
  it('wybiera liczbę tuż nad ostatnim przebiegiem', () => {
    expect(parseOdometer('12 345\n112 597\n21', 112000)).toBe(112597);
  });
  it('bez znanego przebiegu bierze największą', () => {
    expect(parseOdometer('TRIP 345\n98765')).toBe(98765);
  });
  it('brak cyfr', () => {
    expect(parseOdometer('abc')).toBeNull();
  });
});

import { upcomingEvents } from './upcoming';

describe('upcomingEvents', () => {
  const plan = { inspectionMonths: 12, oilMonths: 12, oilKm: 10000 };
  it('przegląd rok po poprzednim', () => {
    const r = upcomingEvents([ev({ type: 'INSPECTION', date: '2026-03-15' })], plan, '2026-06-01');
    expect(r).toEqual([jasmine.objectContaining({ type: 'INSPECTION', dueDate: '2027-03-15', by: 'time' })]);
  });
  it('olej: wcześniej wypada 10 000 km przy średnio 50 km dziennie', () => {
    const r = upcomingEvents([
      ev({ date: '2026-01-01', odometer: 100000 }),
      ev({ type: 'OIL_CHANGE', date: '2026-01-01', odometer: 100000 }),
      ev({ date: '2026-03-02', odometer: 103000 }), // 60 dni, 50 km/dzień
    ], plan, '2026-03-10');
    // 7000 km left / 50 = 140 days after 2026-03-02
    expect(r[0]).toEqual(jasmine.objectContaining({ type: 'OIL_CHANGE', dueDate: '2026-07-20', dueKm: 110000, by: 'km' }));
  });
  it('olej: wcześniej wypada termin, gdy jeździ się mało', () => {
    const r = upcomingEvents([
      ev({ type: 'OIL_CHANGE', date: '2026-01-31', odometer: 100000 }),
      ev({ date: '2026-12-31', odometer: 101000 }),
    ], plan, '2027-01-05');
    expect(r[0]).toEqual(jasmine.objectContaining({ dueDate: '2027-01-31', by: 'time' }));
  });
  it('bez poprzedniego zdarzenia nic nie planuje; 0 wyłącza regułę', () => {
    expect(upcomingEvents([ev({ type: 'INSPECTION', date: '2026-01-01' })], { ...plan, inspectionMonths: 0 })).toEqual([]);
    expect(upcomingEvents([ev({ date: '2026-01-01' })], plan)).toEqual([]);
  });
});
