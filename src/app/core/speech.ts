import { Capacitor } from '@capacitor/core';

/**
 * Dictation through the Web Speech API (Chrome on Android, Safari on iOS, desktop Chrome/Edge).
 * Android WebView (the Capacitor app) exposes webkitSpeechRecognition but it does not work there,
 * so dictation is offered only in the browser / PWA.
 */

interface SpeechAlternative { transcript: string }
interface SpeechResultEvent { results: ArrayLike<ArrayLike<SpeechAlternative>> }
interface SpeechErrorEvent { error: string }
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = () => recognitionCtor() != null;

export class SpeechError extends Error {
  constructor(readonly code: string) {
    super(
      code === 'not-allowed' || code === 'service-not-allowed' ? 'Brak dostępu do mikrofonu. Zezwól na niego w ustawieniach przeglądarki.'
        : code === 'no-speech' ? 'Nic nie usłyszałem. Spróbuj jeszcze raz.'
        : code === 'network' ? 'Rozpoznawanie mowy wymaga połączenia z internetem.'
        : code === 'audio-capture' ? 'Nie znaleziono mikrofonu.'
        : 'Nie udało się rozpoznać mowy.',
    );
  }
}

let active: Recognition | null = null;

/** Stops the dictation in progress, if any (its promise rejects with code "aborted"). */
export function stopListening() {
  active?.abort();
  active = null;
}

/**
 * Listens for one phrase and resolves with the recognised alternatives, best first.
 * Starting a new dictation cancels the previous one.
 */
export function listen(lang = 'pl-PL'): Promise<string[]> {
  const Ctor = recognitionCtor();
  if (!Ctor) return Promise.reject(new SpeechError('unsupported'));
  stopListening();
  return new Promise((resolve, reject) => {
    const r = new Ctor();
    active = r;
    r.lang = lang;
    r.interimResults = false;
    r.continuous = false;
    r.maxAlternatives = 5;
    let done = false;
    r.onresult = e => {
      done = true;
      const first = e.results[0];
      const alts: string[] = [];
      for (let i = 0; first && i < first.length; i++) alts.push(first[i].transcript.trim());
      resolve(alts.filter(Boolean));
    };
    r.onerror = e => {
      done = true;
      reject(new SpeechError(e.error));
    };
    r.onend = () => {
      if (active === r) active = null;
      if (!done) reject(new SpeechError('no-speech'));
    };
    try {
      r.start();
    } catch {
      active = null;
      reject(new SpeechError('start'));
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Polish numbers: "123 400", "42,5", "6 zł 49 gr", "czterdzieści dwa przecinek pięć",
// "sto dwadzieścia trzy tysiące czterysta", "sześć złotych czterdzieści dziewięć groszy".

const UNITS: Record<string, number> = {
  zero: 0, jeden: 1, jedna: 1, jedno: 1, dwa: 2, dwie: 2, trzy: 3, cztery: 4, pięć: 5, sześć: 6, siedem: 7, osiem: 8, dziewięć: 9,
  dziesięć: 10, jedenaście: 11, dwanaście: 12, trzynaście: 13, czternaście: 14, piętnaście: 15, szesnaście: 16, siedemnaście: 17,
  osiemnaście: 18, dziewiętnaście: 19, dwadzieścia: 20, trzydzieści: 30, czterdzieści: 40, pięćdziesiąt: 50, sześćdziesiąt: 60,
  siedemdziesiąt: 70, osiemdziesiąt: 80, dziewięćdziesiąt: 90, sto: 100, dwieście: 200, trzysta: 300, czterysta: 400, pięćset: 500,
  sześćset: 600, siedemset: 700, osiemset: 800, dziewięćset: 900,
};
const isThousand = (w: string) => /^tysi[ąę]c/.test(w);
const isMillion = (w: string) => /^milion/.test(w);
const isZloty = (w: string) => w === 'zł' || /^złot/.test(w);
const isGrosz = (w: string) => w === 'gr' || /^grosz/.test(w);

const tokenize = (s: string): string[] => s.match(/\d+|[a-ząćęłńóśźż]+/g) ?? [];

/** Integer (or x.5 with "pół") from tokens; unknown words such as "km", "litrów" are skipped. */
function parseWhole(tokens: string[]): number | null {
  let total = 0;
  let current = 0;
  let found = false;
  let prevDigits = false;
  for (const t of tokens) {
    if (/^\d+$/.test(t)) {
      const n = Number(t);
      // "123 400" — speech recognisers group thousands with spaces.
      current = prevDigits && t.length === 3 ? current * 1000 + n : current + n;
      found = true;
      prevDigits = true;
      continue;
    }
    prevDigits = false;
    if (t in UNITS) {
      current += UNITS[t];
      found = true;
    } else if (isThousand(t)) {
      total += (found && current ? current : 1) * 1000;
      current = 0;
      found = true;
    } else if (isMillion(t)) {
      total += (found && current ? current : 1) * 1_000_000;
      current = 0;
      found = true;
    } else if (t === 'pół') {
      current += 0.5;
      found = true;
    } else if (t === 'półtora' || t === 'półtorej') {
      current += 1.5;
      found = true;
    }
  }
  return found ? total + current : null;
}

/** Digits after the decimal separator: "5" -> 0.5, "czterdzieści dziewięć" -> 0.49, "zero pięć" -> 0.05. */
function parseFraction(tokens: string[]): number | null {
  const nums = tokens.filter(t => /^\d+$/.test(t) || t in UNITS);
  if (!nums.length) return null;
  if (nums.every(t => /^\d+$/.test(t))) return Number('0.' + nums.join(''));
  if (nums.every(t => /^\d$/.test(t) || (t in UNITS && UNITS[t] < 10))) {
    return Number('0.' + nums.map(t => (/^\d$/.test(t) ? t : UNITS[t])).join(''));
  }
  let zeros = 0;
  while (nums[zeros] === 'zero' || nums[zeros] === '0') zeros++;
  const rest = parseWhole(nums.slice(zeros));
  return rest == null ? null : Number('0.' + '0'.repeat(zeros) + rest);
}

/** Parses a number spoken in Polish (digits or words); null when nothing numeric was said. */
export function parsePolishNumber(text: string): number | null {
  const s = text.toLowerCase().replace(/\u00a0/g, ' ').replace(/(\d)\s*[,.]\s*(\d)/g, '$1 przecinek $2');
  const tokens = tokenize(s);
  if (!tokens.length) return null;

  // "6 zł 49 gr", "sześć złotych czterdzieści dziewięć (groszy)"
  const zl = tokens.findIndex(isZloty);
  if (zl > 0 && !tokens.includes('przecinek') && !tokens.includes('kropka')) {
    const whole = parseWhole(tokens.slice(0, zl));
    const groszTokens = tokens.slice(zl + 1).filter(t => !isGrosz(t));
    const grosze = parseWhole(groszTokens);
    if (whole == null) return null;
    return grosze != null && Number.isInteger(grosze) && grosze < 100 ? round(whole + grosze / 100) : whole;
  }

  const sep = tokens.findIndex(t => t === 'przecinek' || t === 'kropka');
  if (sep >= 0) {
    const whole = parseWhole(tokens.slice(0, sep)) ?? 0;
    const frac = parseFraction(tokens.slice(sep + 1));
    return frac == null ? (sep > 0 ? parseWhole(tokens.slice(0, sep)) : null) : round(whole + frac);
  }
  return parseWhole(tokens);
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** First alternative that holds a number. */
export function firstNumber(alternatives: string[]): number | null {
  for (const a of alternatives) {
    const n = parsePolishNumber(a);
    if (n != null) return n;
  }
  return null;
}

/** Dictated text appended to what is already in the field, starting with a capital letter when the field is empty. */
export function appendDictation(current: string | null | undefined, said: string): string {
  const text = said.trim();
  if (!text) return current ?? '';
  const base = (current ?? '').trimEnd();
  if (!base) return text.charAt(0).toUpperCase() + text.slice(1);
  const sentenceEnded = /[.!?]$/.test(base);
  return `${base} ${sentenceEnded ? text.charAt(0).toUpperCase() + text.slice(1) : text}`;
}
