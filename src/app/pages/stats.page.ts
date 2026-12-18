import { Component, HostListener, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import {
  IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonLabel, IonSegment, IonSegmentButton, IonTitle, IonToolbar,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { EVENT_COLORS, EVENT_ICONS, EVENT_LABELS, EVENT_TYPES, EventType, TimelineItem } from '../core/models';
import { computeStats, costPerKmByYear, fullTankSegments, lastYearCostPerKm } from '../core/stats';
import { ChartPoint, DateChartComponent } from './date-chart.component';
import { BarChartComponent, distanceByPeriod } from './bar-chart.component';

@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [
    DecimalPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonIcon, IonSegment, IonSegmentButton, IonLabel, DateChartComponent, BarChartComponent,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="'/vehicle/' + id()" text="" /></ion-buttons>
        <ion-title>Statystyki · {{ vehicle()?.name }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @let s = stats();
      <div class="tk-hero">
        <div><div class="val">{{ s.avgConsumption != null ? (s.avgConsumption | number: '1.1-1') : '—' }}</div><div class="lbl">l/100 km średnio</div></div>
        <div><div class="val">{{ s.costPer100km != null ? (s.costPer100km | number: '1.2-2') + ' zł' : '—' }}</div><div class="lbl">koszt na 100 km</div></div>
      </div>
      <div class="tiles">
        <div class="tk-card tile tk-anim"><ion-icon name="speedometer-outline" /><b>{{ s.distance != null ? (s.distance | number: '1.0-0') : '—' }}</b><span>km przejechane</span></div>
        <div class="tk-card tile tk-anim" style="animation-delay: 40ms"><ion-icon name="water-outline" /><b>{{ s.liters | number: '1.0-1' }} l</b><span>{{ s.fillUps }} tankowań</span></div>
        <div class="tk-card tile tk-anim" style="animation-delay: 80ms"><ion-icon name="wallet-outline" /><b>{{ s.totalCost | number: '1.2-2' }} zł</b><span>koszty razem</span></div>
      </div>
      @if (odometer().length > 1) {
        <div class="tk-card chart tk-anim" style="animation-delay: 100ms" [class.full]="expanded() === 'odo'">
          <h3><span class="tk-badge sm"><ion-icon name="speedometer-outline" /></span> Przebieg <button type="button" class="expand" (click)="toggleExpand('odo')" [attr.aria-label]="expanded() === 'odo' ? 'Zmniejsz wykres' : 'Powiększ wykres'"><ion-icon [name]="expanded() === 'odo' ? 'contract-outline' : 'expand-outline'" /></button></h3>
          <ion-segment [value]="odoView()" (ionChange)="odoView.set($any($event.detail.value))">
            <ion-segment-button value="odometer"><ion-label>Licznik</ion-label></ion-segment-button>
            <ion-segment-button value="year"><ion-label>Km / rok</ion-label></ion-segment-button>
            <ion-segment-button value="month"><ion-label>Km / miesiąc</ion-label></ion-segment-button>
          </ion-segment>
          @if (odoView() === 'odometer') {
            <app-date-chart [points]="odometer()" unit="km" [cumulative]="true" [height]="chartHeight('odo')" />
          } @else {
            <app-bar-chart [bars]="odoBars()" unit="km" [height]="chartHeight('odo')" />
          }
        </div>
      }
      @if (s.distance) {
        <div class="tk-card report tk-anim" style="animation-delay: 110ms">
          <h3><span class="tk-badge sm"><ion-icon name="wallet-outline" /></span> Koszt na km</h3>
          @if (lastYear(); as ly) {
            <p class="muted period">Ostatnie 12 miesięcy · {{ ly.km | number: '1.0-0' }} km</p>
            <div class="kpis">
              <div><b>{{ ly.perKm != null ? (ly.perKm | number: '1.2-2') + ' zł' : '—' }}</b><span>na km, wszystko</span></div>
              <div><b>{{ ly.fuelPerKm != null ? (ly.fuelPerKm | number: '1.2-2') + ' zł' : '—' }}</b><span>na km, paliwo</span></div>
              <div><b>{{ ly.otherPerKm != null ? (ly.otherPerKm | number: '1.2-2') + ' zł' : '—' }}</b><span>na km, reszta</span></div>
            </div>
          }
          <div class="table-wrap">
            <table>
              <thead><tr><th>Rok</th><th>km</th><th>Koszty</th><th>zł/km</th><th>Paliwo zł/km</th><th>r/r</th></tr></thead>
              <tbody>
                @for (y of yearly(); track y.year) {
                  <tr>
                    <td>{{ y.year }}</td>
                    <td>{{ y.km | number: '1.0-0' }}</td>
                    <td>{{ y.cost | number: '1.0-0' }} zł</td>
                    <td><b>{{ y.perKm != null ? (y.perKm | number: '1.2-2') : '—' }}</b></td>
                    <td>{{ y.fuelPerKm != null ? (y.fuelPerKm | number: '1.2-2') : '—' }}</td>
                    <td [class.up]="(y.change ?? 0) > 0" [class.down]="(y.change ?? 0) < 0">
                      {{ y.change != null ? ((y.change > 0 ? '+' : '') + (y.change * 100 | number: '1.0-0') + '%') : '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="muted hint">Km w roku liczone z odczytów licznika, rozłożone proporcjonalnie do dni. Wzrost zł/km jest na czerwono.</p>
        </div>
      }
      <div class="tk-card bars tk-anim" style="animation-delay: 120ms">
        <h3>Koszty wg rodzaju</h3>
        @for (row of byType(); track row.type) {
          <button type="button" class="bar-row" [class.active]="selected() === row.type" [attr.aria-pressed]="selected() === row.type"
            [style.--cat]="colors[row.type]" (click)="select(row.type)">
            <span class="tk-badge sm"><ion-icon [name]="icons[row.type]" /></span>
            <div class="bar-body">
              <div class="bar-label"><span>{{ labels[row.type] }}</span><span>
                @if (s.distance) { <small class="muted">{{ row.cost / s.distance | number: '1.2-2' }} zł/km · </small> }
                <b>{{ row.cost | number: '1.2-2' }} zł</b></span></div>
              <div class="bar"><div class="fill" [style.width.%]="row.pct"></div></div>
            </div>
          </button>
        } @empty {
          <p class="muted">Brak kosztów do pokazania.</p>
        }
        @if (byType().length && !selected()) { <p class="muted hint">Kliknij kategorię, aby zobaczyć wykres w czasie.</p> }
      </div>

      @if (selected(); as t) {
        <div class="tk-card chart tk-anim" [style.--cat]="colors[t]" [class.full]="expanded() === 'cat'">
          <h3><span class="tk-badge sm"><ion-icon [name]="icons[t]" /></span> {{ labels[t] }} w czasie <button type="button" class="expand" (click)="toggleExpand('cat')" [attr.aria-label]="expanded() === 'cat' ? 'Zmniejsz wykres' : 'Powiększ wykres'"><ion-icon [name]="expanded() === 'cat' ? 'contract-outline' : 'expand-outline'" /></button></h3>
          @if (t === 'FUEL') {
            <ion-segment [value]="metric()" (ionChange)="metric.set($any($event.detail.value))">
              <ion-segment-button value="cost"><ion-label>Koszt</ion-label></ion-segment-button>
              <ion-segment-button value="consumption"><ion-label>Spalanie</ion-label></ion-segment-button>
              <ion-segment-button value="price"><ion-label>Cena/l</ion-label></ion-segment-button>
            </ion-segment>
          }
          <app-date-chart [points]="series().points" [unit]="series().unit" [color]="colors[t]" [showSum]="series().unit === 'zł'" [height]="chartHeight('cat')" />
        </div>
      }
      <p class="ion-padding-horizontal muted"><small>Spalanie liczone metodą „od pełna do pełna”: potrzeba co najmniej dwóch tankowań do pełna z przebiegiem.</small></p>
    </ion-content>
  `,
  styles: `
    .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: -16px 16px 0; position: relative; }
    .tile { margin: 0; padding: 14px 8px; display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; }
    .tile ion-icon { font-size: 24px; color: var(--ion-color-primary); }
    .tile b { font-size: 1.05rem; }
    .tile span { font-size: 0.75rem; color: var(--ion-color-medium); }
    .bars { padding: 4px 16px 12px; }
    .bar-row { all: unset; box-sizing: border-box; width: 100%; cursor: pointer; display: flex; align-items: center; gap: 12px;
      margin: 4px 0; padding: 6px 8px; border-radius: 12px; transition: background .15s; }
    .bar-row:hover, .bar-row.active { background: color-mix(in srgb, var(--cat) 10%, transparent); }
    .bar-row:focus-visible { outline: 2px solid var(--cat); }
    .hint { font-size: 0.8rem; text-align: center; }
    .chart { padding: 4px 16px 14px; }
    .chart h3 { display: flex; align-items: center; gap: 10px; }
    .expand { all: unset; cursor: pointer; margin-left: auto; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%;
      font-size: 20px; color: var(--ion-color-medium); transition: background .15s, color .15s, transform .15s; }
    .expand:hover { background: var(--ion-color-light); color: var(--ion-color-primary); transform: scale(1.08); }
    .expand:focus-visible { outline: 2px solid var(--ion-color-primary); }
    /* Enlarged chart: the card covers the app column and fills the window height. */
    .chart.full { position: fixed; z-index: 20; top: 56px; /* below the page toolbar, which sits above ion-content */ bottom: 0; left: 50%; transform: translateX(-50%); width: min(100vw, 760px);
      margin: 0; border-radius: 0; overflow: auto; box-sizing: border-box; animation: tk-grow .25s ease-out; }
    :host-context(body.tk-wide) .chart.full { width: 100vw; }
    @keyframes tk-grow { from { opacity: 0; transform: translateX(-50%) scale(0.96); } }
    @media (prefers-reduced-motion: reduce) { .chart.full { animation: none; } }
    ion-segment { margin-bottom: 12px; }
    .tk-badge.sm { width: 32px; height: 32px; font-size: 16px; }
    .bar-body { flex: 1; }
    .bar-label { display: flex; justify-content: space-between; font-size: 0.9rem; margin-bottom: 4px; }
    .bar { height: 8px; border-radius: 4px; background: color-mix(in srgb, var(--cat) 15%, transparent); overflow: hidden; }
    .fill { height: 100%; border-radius: 4px; background: var(--cat); animation: grow .6s ease both; transform-origin: left; }
    @keyframes grow { from { transform: scaleX(0); } }
    .muted { color: var(--ion-color-medium); }
    .report { padding: 4px 16px 12px; }
    .report h3 { display: flex; align-items: center; gap: 10px; }
    .period { margin: -4px 0 8px; font-size: 0.8rem; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 10px; }
    .kpis div { display: flex; flex-direction: column; align-items: center; padding: 8px 4px; border-radius: 10px; text-align: center;
      background: color-mix(in srgb, var(--ion-color-primary) 10%, transparent); }
    .kpis span { font-size: 0.72rem; color: var(--ion-color-medium); }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; font-variant-numeric: tabular-nums; }
    th { font-size: 0.72rem; font-weight: 600; color: var(--ion-color-medium); text-align: right; padding: 4px 6px; white-space: nowrap; }
    td { text-align: right; padding: 7px 6px; border-top: 1px solid color-mix(in srgb, var(--ion-color-medium) 18%, transparent); white-space: nowrap; }
    th:first-child, td:first-child { text-align: left; }
    tbody tr { transition: background .15s; }
    tbody tr:hover { background: color-mix(in srgb, var(--ion-color-primary) 6%, transparent); }
    .up { color: var(--ion-color-danger); }
    .down { color: var(--ion-color-success); }
  `,
})
export class StatsPage {
  readonly id = input.required<string>();
  private readonly repo = inject(RepoService);
  private readonly items = signal<TimelineItem[]>([]);
  readonly stats = computed(() => computeStats(this.items()));
  readonly vehicle = computed(() => this.repo.vehicles().find(v => v.id === this.id()));
  readonly byType = computed(() => {
    const c = this.stats().costByType;
    const max = Math.max(0, ...Object.values(c).map(v => v ?? 0));
    return EVENT_TYPES.filter(t => (c[t] ?? 0) > 0)
      .map(t => ({ type: t, cost: c[t]!, pct: (c[t]! / max) * 100 }))
      .sort((a, b) => b.cost - a.cost);
  });
  /** Odometer readings over time, one per day (the highest that day). */
  readonly odometer = computed((): ChartPoint[] => {
    const byDay = new Map<string, number>();
    for (const e of this.items()) if (e.odometer) byDay.set(e.date, Math.max(byDay.get(e.date) ?? 0, e.odometer));
    return [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, value]) => ({ date, value }));
  });
  readonly odoView = signal<'odometer' | 'year' | 'month'>('odometer');
  readonly lastYear = computed(() => lastYearCostPerKm(this.items(), this.odometer()));
  readonly yearly = computed(() => costPerKmByYear(this.items(), distanceByPeriod(this.odometer(), 'year')));
  readonly odoBars = computed(() => distanceByPeriod(this.odometer(), this.odoView() === 'year' ? 'year' : 'month'));
  readonly selected = signal<EventType | null>(null);
  /** Which chart card is enlarged to the window height. */
  readonly expanded = signal<'odo' | 'cat' | null>(null);
  private readonly winH = signal(window.innerHeight);
  readonly metric = signal<'cost' | 'consumption' | 'price'>('cost');
  readonly series = computed((): { points: ChartPoint[]; unit: string } => {
    const t = this.selected();
    const asc = this.items().filter(e => e.type === t).sort((a, b) => a.date.localeCompare(b.date));
    if (t === 'FUEL' && this.metric() === 'consumption') {
      const seg = fullTankSegments(this.items());
      return { unit: 'l/100 km', points: asc.filter(e => seg.has(e.id)).map(e => ({ date: e.date, value: seg.get(e.id)!.consumption })) };
    }
    if (t === 'FUEL' && this.metric() === 'price') {
      return { unit: 'zł/l', points: asc.filter(e => e.pricePerLiter != null).map(e => ({ date: e.date, value: e.pricePerLiter! })) };
    }
    return { unit: 'zł', points: asc.filter(e => e.cost != null).map(e => ({ date: e.date, value: e.cost! })) };
  });
  readonly labels = EVENT_LABELS;
  readonly icons = EVENT_ICONS;
  readonly colors = EVENT_COLORS;

  /** Chart height: normal 200 px, or whatever fills the window around the card's header, tabs and summary. */
  chartHeight(card: 'odo' | 'cat') {
    return this.expanded() === card ? Math.max(200, this.winH() - 380) : 200;
  }

  toggleExpand(card: 'odo' | 'cat') {
    this.expanded.set(this.expanded() === card ? null : card);
  }

  @HostListener('window:resize') onResize() { this.winH.set(window.innerHeight); }
  @HostListener('document:keydown.escape') onEsc() { this.expanded.set(null); }

  select(t: EventType) {
    this.selected.set(this.selected() === t ? null : t);
    this.metric.set('cost');
  }

  constructor() {
    // Data changed by sync from another device while this page is open.
    effect(() => {
      if (this.repo.dataVersion()) untracked(() => this.ionViewWillEnter());
    });
  }

  async ionViewWillEnter() {
    this.items.set(await this.repo.timeline(this.id()));
  }
}
