import type { Worker } from 'tesseract.js';

/** What a fuel receipt or invoice gave away. Every value is a suggestion the user confirms. */
export interface ReceiptGuess {
  cost?: number;
  liters?: number;
  pricePerLiter?: number;
}

const NUM = String.raw`\d{1,6}\s?[.,]\s?\d{2,3}`;
const toNum = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));

/** Polish fuel receipts and invoices: "SUMA PLN 261,61", "40,31 l x 6,49", "Ilość 40,310 L", "Cena 6,49 zł/l". */
export function parseReceipt(text: string): ReceiptGuess {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const g: ReceiptGuess = {};

  // Total: the line with SUMA / RAZEM / DO ZAPŁATY (OCR often loses Polish letters), else the next line's number.
  const totalRe = /(SUMA|RAZEM|DO\s*ZAP|NALE[ZŻ]|TOTAL|BRUTTO)/i;
  for (let i = 0; i < lines.length && g.cost == null; i++) {
    if (!totalRe.test(lines[i])) continue;
    const nums = [lines[i], lines[i + 1] ?? ''].map(l => l.match(new RegExp(NUM, 'g')) ?? []).find(m => m.length);
    if (nums) g.cost = toNum(nums[nums.length - 1]);
  }

  // Quantity x unit price, the usual fuel line. OCR often reads the "l" unit as 1, I or |.
  const qty = text.match(new RegExp(`(${NUM})\\s*(?:[lL1I|]|litr\\w*)?\\s*[x×*]\\s*(${NUM})`));
  if (qty) {
    g.liters = toNum(qty[1]);
    g.pricePerLiter = toNum(qty[2]);
  } else {
    const l = text.match(new RegExp(`(${NUM})\\s*(?:l|L|litr\\w*|dm3)\\b`));
    if (l) g.liters = toNum(l[1]);
    const p = text.match(new RegExp(`(${NUM})\\s*(?:z[lł]|PLN)\\s*/\\s*(?:l|L|litr)`, 'i'));
    if (p) g.pricePerLiter = toNum(p[1]);
  }
  // A total of exactly liters x price confirms the reading; without a total, derive it.
  if (g.cost == null && g.liters != null && g.pricePerLiter != null) g.cost = Math.round(g.liters * g.pricePerLiter * 100) / 100;
  for (const k of ['cost', 'liters', 'pricePerLiter'] as const) if (!(g[k]! > 0)) delete g[k];
  return g;
}

/** Odometer photo: a 3–7 digit number (groups may be split by a space). Prefers the one just above the last known reading. */
export function parseOdometer(text: string, last?: number | null): number | null {
  const found = (text.match(/\d[\d ]{1,8}\d/g) ?? [])
    .flatMap(m => [m.replace(/ /g, ''), ...m.split(' ')])
    .filter(d => d.length >= 3 && d.length <= 7)
    .map(Number);
  if (!found.length) return null;
  if (last != null) {
    const above = found.filter(n => n >= last).sort((a, b) => a - b);
    if (above.length) return above[0];
  }
  return Math.max(...found);
}

let worker: Promise<Worker> | null = null;

/** Tesseract runs on the device; worker, engine and Polish model ship in assets, so it works offline. */
function getWorker(): Promise<Worker> {
  const url = (p: string) => new URL(p, document.baseURI).href;
  worker ??= import('tesseract.js').then(({ createWorker, OEM }) =>
    createWorker('pol', OEM.LSTM_ONLY, {
      workerPath: url('assets/tesseract/worker.min.js'),
      corePath: url('assets/tesseract/core'),
      langPath: url('assets/tesseract/lang'),
      gzip: true,
    }),
  );
  worker.catch(() => (worker = null));
  return worker;
}

export async function readText(image: string, digitsOnly = false): Promise<string> {
  const w = await getWorker();
  await w.setParameters({
    tessedit_char_whitelist: digitsOnly ? '0123456789 ' : '',
    // 11 = sparse text: a counter in a dashboard photo; 3 = automatic layout for a receipt.
    tessedit_pageseg_mode: (digitsOnly ? '11' : '3') as never,
  });
  return (await w.recognize(image)).data.text;
}
