import { Component, DestroyRef, ElementRef, computed, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';

export interface ChartPoint {
  date: string; // YYYY-MM-DD
  value: number;
}

const W = 480;
const H = 200;
const PAD = { l: 44, r: 12, t: 22, b: 10 };
const LABEL_LIMIT = 12; // above this many points, values show on tap/hover instead of above every point
const MA_WINDOW = 5;

/** Moving average over the last `window` points (fewer at the start). */
export function movingAverage(values: number[], window = MA_WINDOW): number[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1);
    return slice.reduce((s, v) => s + v, 0) / slice.length;
  });
}

/** Dependency-free SVG line chart over time: values, average line, moving average, tap/hover details. */
@Component({
  selector: 'app-date-chart',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  template: `
    @if (points().length) {
      <div class="summary">
        @if (cumulative()) {
          <div><b>{{ max() - min() | number: '1.0-0' }}</b><span>przyrost</span></div>
          <div><b>{{ perMonth() * 12 | number: '1.0-0' }}</b><span>na rok</span></div>
          <div><b>{{ perMonth() | number: '1.0-0' }}</b><span>na miesiąc</span></div>
          <div><b>{{ max() | number: '1.0-0' }}</b><span>ostatnio</span></div>
        } @else {
          <div><b>{{ avg() | number: '1.0-2' }}</b><span>średnio</span></div>
          <div><b>{{ min() | number: '1.0-2' }}</b><span>min</span></div>
          <div><b>{{ max() | number: '1.0-2' }}</b><span>max</span></div>
        }
        @if (showSum()) { <div><b>{{ sum() | number: '1.0-2' }}</b><span>suma</span></div> }
        <div><b>{{ points().length }}</b><span>wpisów</span></div>
      </div>
      <p class="unit">{{ unit() }}</p>
      <svg [attr.viewBox]="'0 0 ' + w() + ' ' + h()" role="img" [attr.aria-label]="ariaLabel()"
        (pointermove)="pick($event)" (pointerdown)="pick($event)" (pointerleave)="active.set(null)">
        <defs>
          <linearGradient [attr.id]="gradId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" [attr.stop-color]="color()" stop-opacity="0.35" />
            <stop offset="1" [attr.stop-color]="color()" stop-opacity="0" />
          </linearGradient>
        </defs>
        @for (g of grid(); track g.y) {
          <line [attr.x1]="padL" [attr.x2]="w() - padR" [attr.y1]="g.y" [attr.y2]="g.y" class="grid" />
          <text [attr.x]="padL - 6" [attr.y]="g.y + 4" class="ylab">{{ g.value | number: yFormat() }}</text>
        }
        @if (shape().length > 1) {
          <path [attr.d]="area()" [attr.fill]="'url(#' + gradId + ')'" class="fade" />
          <path [attr.d]="line()" fill="none" [attr.stroke]="color()" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" pathLength="1" class="draw" />
          @if (!cumulative()) { <path [attr.d]="maLine()" fill="none" class="ma draw-late" /> }
        }
        @if (!cumulative()) {
          <line [attr.x1]="padL" [attr.x2]="w() - padR" [attr.y1]="avgY()" [attr.y2]="avgY()" class="avg fade" />
          <text [attr.x]="padL + 4" [attr.y]="avgY() - 5" class="avg-lab fade">śr. {{ avg() | number: '1.0-2' }}</text>
        }
        @if (active(); as a) {
          <line [attr.x1]="a.x" [attr.x2]="a.x" [attr.y1]="padT" [attr.y2]="h() - padB" class="guide" />
          <line [attr.x1]="padL" [attr.x2]="w() - padR" [attr.y1]="a.y" [attr.y2]="a.y" class="level" />
          <text [attr.x]="padL - 6" [attr.y]="a.y + 4" class="level-lab">{{ a.value | number: yFormat() }}</text>
        }
        @for (p of shape(); track $index) {
          <circle [attr.cx]="p.x" [attr.cy]="p.y" [attr.r]="active()?.i === $index ? 6 : dense() ? 3 : 4" [attr.fill]="color()" stroke="#fff"
            stroke-width="2" class="pop" [style.animation-delay.ms]="300 + $index * (600 / shape().length)" />
          @if (!dense()) {
            <text [attr.x]="p.x" [attr.y]="p.y - 9" class="vlab pop" [style.animation-delay.ms]="300 + $index * (600 / shape().length)">
              {{ p.value | number: '1.0-1' }}</text>
          }
        }
      </svg>
      <div class="axis">
        <span>{{ points()[0].date | date: 'd MMM yy' }}</span>
        @if (!cumulative()) {
          <span class="legend"><i class="sw" [style.background]="color()"></i>wartość <i class="sw ma-sw"></i>średnia z {{ maWindow }} <i class="sw avg-sw"></i>średnia</span>
        }
        <span>{{ points()[points().length - 1].date | date: 'd MMM yy' }}</span>
      </div>
      <div class="detail" aria-live="polite">
        @if (active(); as a) {
          <b>{{ a.date | date: 'd MMMM yyyy' }}</b>: {{ a.value | number: '1.0-2' }} {{ unit() }}
          @if (!cumulative()) { <span class="muted">(średnia z {{ maWindow }}: {{ a.ma | number: '1.0-2' }})</span> }
        } @else {
          <span class="muted">Dotknij wykresu, aby zobaczyć szczegóły punktu.</span>
        }
      </div>
    } @else {
      <p class="empty">Brak danych do wykresu.</p>
    }
  `,
  styles: `
    :host { display: block; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(64px, 1fr)); gap: 6px; margin-bottom: 8px; }
    .summary div { display: flex; flex-direction: column; align-items: center; padding: 6px 4px; border-radius: 10px;
      background: color-mix(in srgb, var(--cat, var(--ion-color-primary)) 10%, transparent); animation: tk-fade-up .4s ease both; }
    .summary b { font-size: 0.95rem; }
    .summary span, .unit { font-size: 0.7rem; color: var(--ion-color-medium); }
    .unit { margin: 0 0 2px; }
    svg { width: 100%; height: auto; display: block; overflow: visible; touch-action: pan-y; cursor: crosshair; }
    .grid { stroke: color-mix(in srgb, var(--ion-color-medium) 25%, transparent); stroke-dasharray: 3 4; }
    .ylab { font-size: 11px; fill: var(--ion-color-medium); text-anchor: end; }
    .vlab { font-size: 11px; font-weight: 600; fill: currentColor; text-anchor: middle; }
    .avg { stroke: var(--ion-color-medium); stroke-width: 1.5; stroke-dasharray: 6 4; }
    .avg-lab { font-size: 11px; font-weight: 600; fill: var(--ion-color-medium); }
    .ma { stroke: #f59e0b; stroke-width: 2; stroke-dasharray: 5 3; }
    .guide { stroke: var(--ion-color-medium); stroke-width: 1; }
    /* Horizontal level of the picked point, value at its left end over the axis labels. */
    .level { stroke: color-mix(in srgb, var(--ion-color-medium) 55%, transparent); stroke-width: 1; stroke-dasharray: 2 3; pointer-events: none; }
    .level-lab { font-size: 11px; font-weight: 700; text-anchor: end; fill: currentColor; paint-order: stroke;
      stroke: var(--ion-item-background, #fff); stroke-width: 5px; stroke-linejoin: round; pointer-events: none; }
    /* pathLength=1 on the line, so the draw-in covers the whole line at any width. */
    .draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1s ease forwards; }
    .ma.draw-late { stroke-dasharray: 5 3; stroke-dashoffset: 0; animation: tk-fade .6s .8s ease both; }
    .fade { animation: tk-fade .8s .3s ease both; }
    .pop { transform-box: fill-box; transform-origin: center; animation: pop .35s ease both; }
    circle { transition: r .15s; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    @keyframes tk-fade { from { opacity: 0; } }
    @keyframes pop { from { opacity: 0; transform: scale(0); } }
    @media (prefers-reduced-motion: reduce) { .draw, .fade, .pop, .ma.draw-late, .summary div { animation: none; stroke-dashoffset: 0; } }
    .axis { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 0.72rem; color: var(--ion-color-medium); margin-top: 6px; }
    .legend { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; justify-content: center; }
    .sw { display: inline-block; width: 14px; height: 3px; border-radius: 2px; margin-left: 6px; }
    .ma-sw { background: repeating-linear-gradient(90deg, #f59e0b 0 5px, transparent 5px 8px); }
    .avg-sw { background: repeating-linear-gradient(90deg, var(--ion-color-medium) 0 6px, transparent 6px 10px); }
    .detail { min-height: 1.4em; margin-top: 6px; font-size: 0.85rem; text-align: center; }
    .muted, .empty { color: var(--ion-color-medium); }
  `,
})
export class DateChartComponent {
  readonly points = input.required<ChartPoint[]>();
  readonly color = input('#0f766e');
  readonly unit = input('');
  /** Sum makes sense for costs, not for prices or consumption. */
  readonly showSum = input(false);
  /** A running total such as the odometer: no average lines, summary shows growth instead. */
  readonly cumulative = input(false);
  /** Drawing width follows the real width, so 1 SVG unit = 1 px and lines/text keep their size at any width. */
  readonly w = signal(W);
  /** Drawing height in px (the stats page enlarges it to fill the window). */
  readonly height = input(H);
  readonly h = computed(() => Math.max(120, this.height()));
  readonly padL = PAD.l;
  readonly padR = PAD.r;
  readonly padT = PAD.t;
  readonly padB = PAD.b;
  readonly maWindow = MA_WINDOW;
  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    const ro = new ResizeObserver(([e]) => { if (e.contentRect.width > 0) this.w.set(Math.round(e.contentRect.width)); });
    ro.observe(host);
    inject(DestroyRef).onDestroy(() => ro.disconnect());
  }

  readonly gradId = `g${Math.random().toString(36).slice(2)}`;
  readonly active = signal<{ i: number; x: number; y: number; date: string; value: number; ma: number } | null>(null);

  private readonly values = computed(() => this.points().map(p => p.value));
  readonly min = computed(() => Math.min(...this.values()));
  readonly max = computed(() => Math.max(...this.values()));
  readonly sum = computed(() => this.values().reduce((s, v) => s + v, 0));
  readonly avg = computed(() => this.sum() / this.values().length);
  readonly perMonth = computed(() => {
    const pts = this.points();
    const months = (Date.parse(pts[pts.length - 1].date) - Date.parse(pts[0].date)) / (30.44 * 864e5);
    return months > 0 ? (this.max() - this.min()) / months : 0;
  });
  readonly ma = computed(() => movingAverage(this.values()));
  readonly dense = computed(() => this.points().length > LABEL_LIMIT);
  readonly ariaLabel = computed(() =>
    `Wykres: ${this.points().length} wpisów, od ${this.min()} do ${this.max()} ${this.unit()}, średnio ${this.avg().toFixed(2)}`);

  // Y axis from 0 for costs, zoomed in for values that never get near 0 (fuel price, consumption).
  private readonly range = computed(() => {
    const lo = this.min() > this.max() * 0.5 ? this.min() * 0.9 : 0;
    return { lo, hi: this.max() === lo ? lo + 1 : this.max() };
  });
  private y(v: number) {
    const { lo, hi } = this.range();
    return PAD.t + (1 - (v - lo) / (hi - lo)) * (this.h() - PAD.t - PAD.b);
  }

  readonly shape = computed(() => {
    const pts = this.points();
    const t = pts.map(p => Date.parse(p.date));
    const [t0, t1] = [Math.min(...t), Math.max(...t)];
    return pts.map((p, i) => ({
      ...p,
      x: t1 === t0 ? (PAD.l + this.w() - PAD.r) / 2 : PAD.l + ((t[i] - t0) / (t1 - t0)) * (this.w() - PAD.l - PAD.r),
      y: this.y(p.value),
    }));
  });
  private path(ys: number[]) {
    return this.shape().map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  }
  readonly line = computed(() => this.path(this.shape().map(p => p.y)));
  readonly maLine = computed(() => this.path(this.ma().map(v => this.y(v))));
  readonly area = computed(() => {
    const s = this.shape();
    return `${this.line()} L${s[s.length - 1].x.toFixed(1)},${this.h() - PAD.b} L${s[0].x.toFixed(1)},${this.h() - PAD.b} Z`;
  });
  readonly avgY = computed(() => this.y(this.avg()));
  readonly yFormat = computed(() => (this.max() >= 1000 ? '1.0-0' : '1.0-1'));
  readonly grid = computed(() => {
    const { lo, hi } = this.range();
    return [0, 0.5, 1].map(f => ({ y: PAD.t + f * (this.h() - PAD.t - PAD.b), value: hi - f * (hi - lo) }));
  });

  /** Nearest point to the pointer, horizontally. */
  pick(ev: PointerEvent) {
    const svg = ev.currentTarget as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * this.w();
    const s = this.shape();
    let i = 0;
    s.forEach((p, k) => { if (Math.abs(p.x - x) < Math.abs(s[i].x - x)) i = k; });
    this.active.set({ i, x: s[i].x, y: s[i].y, date: s[i].date, value: s[i].value, ma: this.ma()[i] });
  }
}
