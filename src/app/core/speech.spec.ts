import { appendDictation, firstNumber, parsePolishNumber } from './speech';

describe('parsePolishNumber', () => {
  const cases: [string, number | null][] = [
    ['123 400', 123400],
    ['przebieg 123 400 km', 123400],
    ['42', 42],
    ['42,5', 42.5],
    ['42.37 litra', 42.37],
    ['42 przecinek 5', 42.5],
    ['289 zł', 289],
    ['289,99 zł', 289.99],
    ['6 zł 49 gr', 6.49],
    ['6 złotych 49 groszy', 6.49],
    ['sześć złotych czterdzieści dziewięć groszy', 6.49],
    ['dwieście osiemdziesiąt dziewięć złotych', 289],
    ['czterdzieści dwa przecinek pięć', 42.5],
    ['czterdzieści dwa litry', 42],
    ['sześć przecinek cztery dziewięć dziewięć', 6.499],
    ['zero przecinek zero pięć', 0.05],
    ['sto dwadzieścia trzy tysiące czterysta', 123400],
    ['tysiąc dwieście', 1200],
    ['dwa tysiące', 2000],
    ['jedenaście', 11],
    ['42 i pół', 42.5],
    ['półtora', 1.5],
    ['1 200 000', 1200000],
    ['przebieg', null],
    ['', null],
  ];
  for (const [text, expected] of cases) {
    it(`„${text}” → ${expected}`, () => {
      const r = parsePolishNumber(text);
      if (expected == null) expect(r).toBeNull();
      else expect(r).toBeCloseTo(expected, 6);
    });
  }
});

describe('firstNumber', () => {
  it('bierze pierwszą alternatywę z liczbą', () => {
    expect(firstNumber(['przebieg', 'przebieg 100'])).toBe(100);
    expect(firstNumber(['ala ma kota'])).toBeNull();
  });
});

describe('appendDictation', () => {
  it('wielka litera w pustym polu', () => expect(appendDictation('', 'wymiana oleju')).toBe('Wymiana oleju'));
  it('dopisuje po spacji', () => expect(appendDictation('Wymiana oleju', 'i filtrów')).toBe('Wymiana oleju i filtrów'));
  it('nowe zdanie po kropce', () => expect(appendDictation('Olej.', 'filtr powietrza')).toBe('Olej. Filtr powietrza'));
  it('null w polu', () => expect(appendDictation(null, 'test')).toBe('Test'));
});
