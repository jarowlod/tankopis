import { Component, computed, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ChartPoint } from './date-chart.component';

export interface Bar {
  label: string;
  value: number;
}

/**
 * Km driven per calendar period from odometer readings. Between two readings the distance is spread evenly over the
 * days, so a long gap (e.g. April to December) is split across the months it covers instead of landing in one bar.
 */
export function distanceByPeriod(readings: ChartPoint[], period: 'year' | 'month'): Bar[] {
  const key = (t: number) => new Date(t).toISOString().slice(0, period === 'year' ? 4 : 7);
  const periodEnd = (t: number) => {
    const d = new Date(t);
    return period === 'year' ? Date.UTC(d.getUTCFullYear() + 1, 0, 1) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  };
  const sums = new Map<string, number>();
  for (let i = 1; i < readings.length; i++) {
    const [t0, t1] = [Date.parse(readings[i - 1].date), Date.parse(readings[i].date)];
    const km = Math.max(0, readings[i].value - readings[i - 1].value);
    if (t1 <= t0) { sums.set(key(t1), (sums.get(key(t1)) ?? 0) + km); continue; }
    for (let t = t0; t < t1; ) {
      const end = Math.min(periodEnd(t), t1);
      sums.set(key(t), (sums.get(key(t)) ?? 0) + (km * (end - t)) / (t1 - t0));
      t = end;
    }
  }
  if (!sums.size) return [];
  const keys = [...sums.keys()].sort();
  const out: Bar[] = [];
  for (let k = keys[0]; k <= keys[keys.length - 1]; k = next(k)) out.push({ label: k, value: sums.get(k) ?? 0 });
  return out;
}

function next(k: string): string {
  if (k.length === 4) return String(+k + 1);
  const [y, m] = k.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

/** Vertical bar chart in plain HTML/CSS, scrolls sideways when there are many bars. */
@Component({
  selector: 'app-bar-chart',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    @if (bars().length) {
      <div class="summary">
        <div><b>{{ avg() | number: '1.0-0' }}</b><span>średnio</span></div>
        <div><b>{{ maxBar().value | number: '1.0-0' }}</b><span>najwięcej ({{ short(maxBar().label) }})</span></div>
        <div><b>{{ bars().length }}</b><span>{{ bars()[0].label.length === 4 ? 'lat' : 'miesięcy' }}</span></div>
      </div>
      <div class="scroll">
        <div class="plot" [style.min-width.px]="bars().length * 34" [style.height.px]="height()">
          <div class="avg" [style.bottom.%]="(avg() / max()) * 82"><span>śr. {{ avg() | number: '1.0-0' }} {{ unit() }}</span></div>
          @if (active() !== null) {
            <div class="level" [style.bottom.%]="(bars()[active()!].value / max()) * 82"><span>{{ bars()[active()!].value | number: '1.0-0' }}</span></div>
          }
          @for (b of bars(); track b.label; let i = $index) {
            <button type="button" class="col" [class.on]="active() === i" (click)="active.set(active() === i ? null : i)"
              [attr.aria-label]="b.label + ': ' + b.value + ' ' + unit()">
              @if (bars().length <= 14 || active() === i) { <span class="val">{{ b.value | number: '1.0-0' }}</span> }
              <span class="bar" [style.height.%]="(b.value / max()) * 82" [style.background]="color()"
                [style.animation-delay.ms]="i * (500 / bars().length)"></span>
              <span class="lab">{{ short(b.label) }}</span>
            </button>
          }
        </div>
      </div>
      <div class="detail" aria-live="polite">
        @if (active() !== null) {
          <b>{{ full(bars()[active()!].label) }}</b>: {{ bars()[active()!].value | number: '1.0-0' }} {{ unit() }}
        } @else {
          <span class="muted">Dotknij słupka, aby zobaczyć wartość.</span>
        }
      </div>
    } @else {
      <p class="muted">Za mało odczytów licznika.</p>
    }
  `,
  styles: `
    .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 10px; }
    .summary div { display: flex; flex-direction: column; align-items: center; padding: 6px 4px; border-radius: 10px;
      background: color-mix(in srgb, var(--ion-color-primary) 10%, transparent); animation: tk-fade-up .4s ease both; }
    .summary b { font-size: 0.95rem; }
    .summary span { font-size: 0.7rem; color: var(--ion-color-medium); text-align: center; }
    .scroll { overflow-x: auto; scrollbar-width: thin; }
    .plot { position: relative; display: flex; align-items: flex-end; gap: 6px; padding-top: 6px; }
    .avg { position: absolute; left: 0; right: 0; border-top: 1.5px dashed var(--ion-color-medium); margin-bottom: 22px; z-index: 1; pointer-events: none; }
    .avg span { position: absolute; right: 0; top: -16px; font-size: 11px; font-weight: 600; color: var(--ion-color-medium); }
    /* Horizontal level of the picked bar, value at its left end. */
    .level { position: absolute; left: 0; right: 0; border-top: 1px dashed color-mix(in srgb, var(--ion-color-medium) 55%, transparent);
      margin-bottom: 22px; z-index: 2; pointer-events: none; }
    .level span { position: absolute; left: 0; top: -9px; padding: 0 5px; border-radius: 6px; font-size: 11px; font-weight: 700;
      background: var(--ion-item-background, #fff); box-shadow: 0 1px 3px rgba(0,0,0,0.12); }
    .col { all: unset; cursor: pointer; flex: 1; min-width: 28px; height: 100%; display: flex; flex-direction: column;
      justify-content: flex-end; align-items: center; }
    .col:focus-visible { outline: 2px solid var(--ion-color-primary); border-radius: 6px; }
    .bar { width: 100%; max-width: 48px; border-radius: 6px 6px 2px 2px; transform-origin: bottom; animation: grow .6s ease both;
      transition: filter .15s; min-height: 2px; }
    .col.on .bar, .col:hover .bar { filter: brightness(1.2); }
    .val { font-size: 11px; font-weight: 600; margin-bottom: 3px; white-space: nowrap; }
    .lab { font-size: 11px; color: var(--ion-color-medium); margin-top: 4px; height: 18px; white-space: nowrap; }
    @keyframes grow { from { transform: scaleY(0); } }
    @media (prefers-reduced-motion: reduce) { .bar, .summary div { animation: none; } }
    .detail { min-height: 1.4em; margin-top: 6px; font-size: 0.85rem; text-align: center; }
    .muted { color: var(--ion-color-medium); }
  `,
})
export class BarChartComponent {
  readonly bars = input.required<Bar[]>();
  readonly color = input('#0f766e');
  readonly unit = input('');
  /** Plot height in px. */
  readonly height = input(200);
  readonly active = signal<number | null>(null);
  readonly max = computed(() => Math.max(1, ...this.bars().map(b => b.value)));
  readonly avg = computed(() => this.bars().reduce((s, b) => s + b.value, 0) / this.bars().length);
  readonly maxBar = computed(() => this.bars().reduce((a, b) => (b.value > a.value ? b : a)));

  short(label: string) {
    return label.length === 4 ? label : `${MONTHS[+label.slice(5) - 1]} ${label.slice(2, 4)}`;
  }
  full(label: string) {
    return label.length === 4 ? `Rok ${label}` : `${MONTHS[+label.slice(5) - 1]} ${label.slice(0, 4)}`;
  }
}
