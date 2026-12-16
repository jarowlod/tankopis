import { Component, computed, input } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';

export interface ChartPoint {
  date: string; // YYYY-MM-DD
  value: number;
}

const W = 480;
const H = 160;
const PAD = { l: 8, r: 8, t: 12, b: 8 };

/** Small dependency-free SVG line chart over time. */
@Component({
  selector: 'app-date-chart',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  template: `
    @if (points().length) {
      <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" role="img" [attr.aria-label]="ariaLabel()">
        <defs>
          <linearGradient [attr.id]="gradId" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" [attr.stop-color]="color()" stop-opacity="0.35" />
            <stop offset="1" [attr.stop-color]="color()" stop-opacity="0" />
          </linearGradient>
        </defs>
        @for (g of grid(); track g.y) {
          <line [attr.x1]="padL" [attr.x2]="w - padR" [attr.y1]="g.y" [attr.y2]="g.y" class="grid" />
        }
        @if (shape().length > 1) {
          <path [attr.d]="area()" [attr.fill]="'url(#' + gradId + ')'" />
          <path [attr.d]="line()" fill="none" [attr.stroke]="color()" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" class="draw" />
        }
        @for (p of shape(); track $index) {
          <circle [attr.cx]="p.x" [attr.cy]="p.y" r="4" [attr.fill]="color()" stroke="#fff" stroke-width="2">
            <title>{{ p.date | date: 'd MMM yyyy' }}: {{ p.value | number: '1.0-2' }} {{ unit() }}</title>
          </circle>
        }
      </svg>
      <div class="axis">
        <span>{{ points()[0].date | date: 'd MMM yy' }}</span>
        <span>min {{ min() | number: '1.0-2' }} · max {{ max() | number: '1.0-2' }} {{ unit() }}</span>
        <span>{{ points()[points().length - 1].date | date: 'd MMM yy' }}</span>
      </div>
    } @else {
      <p class="empty">Brak danych do wykresu.</p>
    }
  `,
  styles: `
    :host { display: block; }
    svg { width: 100%; height: auto; display: block; overflow: visible; }
    .grid { stroke: color-mix(in srgb, var(--ion-color-medium) 25%, transparent); stroke-dasharray: 3 4; }
    .draw { stroke-dasharray: 2000; stroke-dashoffset: 2000; animation: draw 0.9s ease forwards; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    @media (prefers-reduced-motion: reduce) { .draw { animation: none; stroke-dashoffset: 0; } }
    .axis { display: flex; justify-content: space-between; font-size: 0.75rem; color: var(--ion-color-medium); margin-top: 6px; }
    .empty { color: var(--ion-color-medium); }
  `,
})
export class DateChartComponent {
  readonly points = input.required<ChartPoint[]>();
  readonly color = input('#0f766e');
  readonly unit = input('');
  readonly w = W;
  readonly h = H;
  readonly padL = PAD.l;
  readonly padR = PAD.r;
  readonly gradId = `g${Math.random().toString(36).slice(2)}`;

  readonly min = computed(() => Math.min(...this.points().map(p => p.value)));
  readonly max = computed(() => Math.max(...this.points().map(p => p.value)));
  readonly ariaLabel = computed(() => `Wykres: ${this.points().length} punktów, od ${this.min()} do ${this.max()} ${this.unit()}`);

  readonly shape = computed(() => {
    const pts = this.points();
    const t = pts.map(p => Date.parse(p.date));
    const [t0, t1] = [Math.min(...t), Math.max(...t)];
    // Y axis from 0 for costs, but zoomed for values that never get near 0 (fuel price, consumption).
    const lo = this.min() > this.max() * 0.5 ? this.min() * 0.9 : 0;
    const hi = this.max() === lo ? lo + 1 : this.max();
    return pts.map((p, i) => ({
      ...p,
      x: t1 === t0 ? W / 2 : PAD.l + ((t[i] - t0) / (t1 - t0)) * (W - PAD.l - PAD.r),
      y: PAD.t + (1 - (p.value - lo) / (hi - lo)) * (H - PAD.t - PAD.b),
    }));
  });
  readonly line = computed(() => this.shape().map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
  readonly area = computed(() => {
    const s = this.shape();
    return `${this.line()} L${s[s.length - 1].x.toFixed(1)},${H - PAD.b} L${s[0].x.toFixed(1)},${H - PAD.b} Z`;
  });
  readonly grid = computed(() => [0, 0.5, 1].map(f => ({ y: PAD.t + f * (H - PAD.t - PAD.b) })));
}
