import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe, formatDate, formatNumber } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonItem,
  IonItemOption, IonItemOptions, IonItemSliding, IonLabel, IonList, IonTitle, IonToolbar, NavController,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { updateWidget } from '../core/widget';
import { EVENT_COLORS, EVENT_ICONS, EVENT_LABELS, EVENT_TYPES, EventType, TimelineItem } from '../core/models';
import { computeStats, fullTankSegments } from '../core/stats';
import { loadPlan, upcomingEvents } from '../core/upcoming';
import { VehicleAvatarComponent } from './vehicle-avatar.component';
import { SyncButtonComponent } from './sync-button.component';

@Component({
  selector: 'app-timeline',
  standalone: true,
  imports: [
    RouterLink, VehicleAvatarComponent, SyncButtonComponent, DatePipe, DecimalPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonIcon,
    IonContent, IonList, IonItem, IonItemSliding, IonItemOptions, IonItemOption, IonLabel, IonFab, IonFabButton,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/" text="" /></ion-buttons>
        <ion-title>
          <button class="picker" type="button" [routerLink]="['/vehicle', id(), 'edit']" aria-label="Edytuj pojazd">
            @if (vehicle(); as v) { <app-vehicle-avatar class="sm" [vehicle]="v" /> }
            {{ vehicle()?.name }} <ion-icon name="create-outline" />
          </button>
        </ion-title>
        <ion-buttons slot="end">
          <app-sync-button />
          <ion-button [routerLink]="['/vehicle', id(), 'stats']" aria-label="Statystyki"><ion-icon slot="icon-only" name="stats-chart-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @let s = stats();
      <div class="tk-hero">
        <div><div class="val">{{ lastOdometer() != null ? (lastOdometer() | number: '1.0-0') : '—' }}</div><div class="lbl">km przebiegu</div></div>
        <div><div class="val">{{ s.avgConsumption != null ? (s.avgConsumption | number: '1.1-1') : '—' }}</div><div class="lbl">l/100 km</div></div>
        <div><div class="val">{{ s.totalCost | number: '1.0-0' }} zł</div><div class="lbl">wydano łącznie</div></div>
      </div>

      @if (presentTypes().length > 1) {
        <button type="button" class="filter-toggle" [attr.aria-expanded]="filtersOpen()" (click)="filtersOpen.set(!filtersOpen())">
          <ion-icon name="funnel-outline" />
          <span>{{ filterSummary() }}</span>
          <ion-icon class="chev" [class.open]="filtersOpen()" name="chevron-down-outline" />
        </button>
        @if (filtersOpen()) {
          <div class="filters" role="group" aria-label="Filtruj po kategorii">
            <button type="button" class="chip" [class.on]="!filter().size" [attr.aria-pressed]="!filter().size" (click)="filter.set(empty)">Wszystkie</button>
            @for (t of presentTypes(); track t) {
              <button type="button" class="chip" [class.on]="filter().has(t)" [attr.aria-pressed]="filter().has(t)" [style.--cat]="colors[t]"
                (click)="toggle(t)"><ion-icon [name]="icons[t]" /> {{ labels[t] }} <span class="n">{{ counts()[t] }}</span></button>
            }
          </div>
        }
      }

      @if (upcoming().length) {
        <div class="month planned-head tk-anim"><span><ion-icon name="calendar-outline" /> Planowane</span><span>szacunkowo</span></div>
        <ion-list lines="none" class="timeline planned-list">
          @for (u of upcoming(); track u.type; let i = $index) {
            @let d = daysLeft(u.dueDate);
            <ion-item button [detail]="false" class="planned tk-anim" [style.animation-delay.ms]="i * 30"
              [routerLink]="['/vehicle', id(), 'event', 'new']" [queryParams]="{ type: u.type }"
              [attr.aria-label]="'Planowane: ' + labels[u.type] + ', ' + dueText(d) + '. Dodaj wpis.'">
              <span slot="start" class="tk-badge ghost" [style.--cat]="colors[u.type]"><ion-icon [name]="icons[u.type]" /></span>
              <ion-label>
                <h2><strong>{{ labels[u.type] }}</strong> <span class="tag">planowane</span></h2>
                <p>
                  {{ u.dueDate | date: 'd MMM yyyy' }}
                  @if (u.dueKm != null) { · przy {{ u.dueKm | number: '1.0-0' }} km }
                </p>
                <p class="why">{{ u.by === 'km' ? 'wg przebiegu' : 'wg czasu' }}, od {{ u.last.date | date: 'd MMM yyyy' }}</p>
              </ion-label>
              <span slot="end" class="due" [class.soon]="d <= 30" [class.late]="d < 0">{{ dueText(d) }}</span>
            </ion-item>
          }
        </ion-list>
      }

      @for (g of groups(); track g.month) {
        <div class="month tk-anim">
          <span>{{ g.month + '-01' | date: 'LLLL yyyy' }}</span>
          <span>{{ g.total | number: '1.2-2' }} zł</span>
        </div>
        <ion-list lines="none" class="timeline">
          @for (e of g.items; track e.id; let i = $index) {
            <ion-item-sliding class="tk-anim" [style.animation-delay.ms]="i * 30">
              <ion-item button [detail]="false" [routerLink]="['/vehicle', id(), 'event', e.id]">
                <span slot="start" class="tk-badge" [style.--cat]="colors[e.type]"><ion-icon [name]="icons[e.type]" /></span>
                <ion-label>
                  <h2><strong>{{ labels[e.type] }}</strong></h2>
                  <p>
                    {{ e.date | date: 'd MMM' }}
                    @if (e.odometer != null) { · {{ e.odometer | number: '1.0-0' }} km }
                    @if (e.liters != null) { · {{ e.liters | number: '1.0-2' }} l{{ e.fullTank ? '' : ' (niepełny)' }} }
                    @if (e.photos) { · <ion-icon name="camera-outline" class="cam" [attr.aria-label]="e.photos + ' zdjęć'" /> }
                  </p>
                  @if (e.note) { <p class="note">{{ e.note }}</p> }
                </ion-label>
                <div slot="end" class="end">
                  @if (e.cost != null) { <span class="cost">{{ e.cost | number: '1.2-2' }} zł</span> }
                  @if (segments().get(e.id); as seg) {
                    <span class="cons" [title]="(seg.km | number: '1.0-0') + ' km od poprzedniego pełnego'">{{ seg.consumption | number: '1.1-1' }} l/100</span>
                  }
                </div>
              </ion-item>
              <ion-item-options side="end">
                <ion-item-option color="danger" (click)="remove(e)"><ion-icon slot="icon-only" name="trash-outline" /></ion-item-option>
              </ion-item-options>
            </ion-item-sliding>
          }
        </ion-list>
      } @empty {
        <div class="tk-empty tk-anim">
          <ion-icon name="water-outline" />
          <p>Brak zdarzeń.<br />Dodaj pierwsze tankowanie przyciskiem +.</p>
        </div>
      }
      <div style="height: 88px"></div>
      <ion-fab slot="fixed" vertical="bottom" horizontal="end">
        <ion-fab-button [routerLink]="['/vehicle', id(), 'event', 'new']" aria-label="Dodaj zdarzenie"><ion-icon name="add" /></ion-fab-button>
      </ion-fab>
    </ion-content>
  `,
  styles: `
    .picker { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
    .picker ion-icon { font-size: 16px; }
    .cam { vertical-align: -2px; }
    .filter-toggle { all: unset; cursor: pointer; display: flex; align-items: center; gap: 8px; margin: 14px 16px 0; padding: 8px 14px;
      border-radius: 999px; font-size: 0.9rem; background: var(--ion-item-background, #fff); box-shadow: 0 1px 4px rgba(0,0,0,0.08); }
    .filter-toggle:focus-visible { outline: 2px solid var(--ion-color-primary); }
    .filter-toggle ion-icon { color: var(--ion-color-primary); }
    .chev { transition: transform .2s; }
    .chev.open { transform: rotate(180deg); }
    .filters { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 16px 2px; animation: tk-fade-up .25s ease both; }
    .chip { all: unset; cursor: pointer; flex: none; display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px;
      font-size: 0.85rem; background: var(--ion-item-background, #fff); box-shadow: 0 1px 4px rgba(0,0,0,0.08);
      border: 1.5px solid transparent; transition: background .15s, color .15s, border-color .15s; }
    .chip ion-icon { color: var(--cat, var(--ion-color-primary)); }
    .chip .n { font-size: 0.75rem; opacity: 0.6; }
    .chip.on { background: var(--cat, var(--ion-color-primary)); color: #fff; }
    .chip.on ion-icon { color: #fff; }
    .chip:focus-visible { border-color: var(--ion-color-primary); }
    app-vehicle-avatar.sm { width: 30px; height: 30px; }
    .month { display: flex; justify-content: space-between; padding: 18px 20px 6px; font-size: 0.8rem; font-weight: 600;
      text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-medium); }
    .timeline { background: transparent; position: relative; padding: 0 0 0 4px; }
    /* vertical line through the badges */
    .timeline::before { content: ''; position: absolute; left: 36px; top: 0; bottom: 0; width: 2px;
      background: color-mix(in srgb, var(--ion-color-medium) 30%, transparent); }
    ion-item { --background: transparent; --padding-start: 12px; }
    ion-item-sliding { background: transparent; }
    .tk-badge { position: relative; z-index: 1; }
    .end { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .cost { font-weight: 700; white-space: nowrap; }
    .cons { font-size: 0.75rem; font-weight: 600; padding: 2px 8px; border-radius: 999px; white-space: nowrap;
      color: #fff; background: var(--cat-fuel, #0ea5e9); }
    .note { font-style: italic; }
    /* Planned (computed) events: dashed and see-through, unlike real entries. */
    .planned-head span:first-child { display: inline-flex; align-items: center; gap: 6px; color: var(--ion-color-primary); }
    .planned-list::before { background: repeating-linear-gradient(to bottom, color-mix(in srgb, var(--ion-color-medium) 40%, transparent) 0 6px, transparent 6px 12px); }
    .planned { --background: transparent; margin: 4px 12px 4px 0; border: 1.5px dashed color-mix(in srgb, var(--ion-color-medium) 45%, transparent);
      border-radius: 14px; opacity: 0.85; transition: opacity .15s, transform .15s, border-color .15s; }
    .planned:hover { opacity: 1; transform: translateX(2px); border-color: var(--ion-color-primary); }
    .tk-badge.ghost { background: var(--ion-background-color, #fff); color: var(--cat); border: 2px dashed var(--cat); box-shadow: none; }
    .tag { margin-left: 6px; font-size: 0.68rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; padding: 1px 6px; border-radius: 6px;
      color: var(--ion-color-medium); border: 1px solid color-mix(in srgb, var(--ion-color-medium) 50%, transparent); vertical-align: 2px; }
    .why { font-size: 0.78rem; }
    .due { font-size: 0.8rem; font-weight: 600; white-space: nowrap; padding: 3px 10px; border-radius: 999px;
      color: var(--ion-color-medium); background: color-mix(in srgb, var(--ion-color-medium) 12%, transparent); }
    .due.soon { color: #fff; background: var(--ion-color-warning); }
    .due.late { color: #fff; background: var(--ion-color-danger); }
  `,
})
export class TimelinePage {
  readonly id = input.required<string>();
  private readonly repo = inject(RepoService);
  private readonly nav = inject(NavController);
  readonly items = signal<TimelineItem[]>([]);
  readonly vehicle = computed(() => this.repo.vehicles().find(v => v.id === this.id()));
  readonly stats = computed(() => computeStats(this.items()));
  readonly segments = computed(() => fullTankSegments(this.items()));
  readonly lastOdometer = computed(() => {
    const odos = this.items().map(e => e.odometer).filter((o): o is number => o != null);
    return odos.length ? Math.max(...odos) : null;
  });
  readonly empty = new Set<EventType>();
  /** Selected categories; empty = show all. */
  readonly filter = signal<Set<EventType>>(this.empty);
  readonly counts = computed(() => {
    const c: Partial<Record<EventType, number>> = {};
    for (const e of this.items()) c[e.type] = (c[e.type] ?? 0) + 1;
    return c;
  });
  readonly presentTypes = computed(() => EVENT_TYPES.filter(t => this.counts()[t]));
  readonly visible = computed(() => (this.filter().size ? this.items().filter(e => this.filter().has(e.type)) : this.items()));

  readonly filtersOpen = signal(false);
  readonly filterSummary = computed(() =>
    this.filter().size ? [...this.filter()].map(t => this.labels[t]).join(', ') + ` (${this.visible().length})` : 'Wszystkie kategorie');

  toggle(t: EventType) {
    const next = new Set(this.filter());
    next.has(t) ? next.delete(t) : next.add(t);
    this.filter.set(next);
  }

  readonly groups = computed(() => {
    const out: { month: string; total: number; items: TimelineItem[] }[] = [];
    for (const e of this.visible()) {
      const month = e.date.slice(0, 7);
      if (out.at(-1)?.month !== month) out.push({ month, total: 0, items: [] });
      out.at(-1)!.items.push(e);
      out.at(-1)!.total += e.cost ?? 0;
    }
    return out;
  });
  private readonly plan = computed(() => (this.items(), loadPlan(this.id()))); // re-read on every reload of items
  readonly upcoming = computed(() => {
    // Timeline runs newest first, so the furthest due date goes on top and the nearest sits just above today's entries.
    const all = upcomingEvents(this.items(), this.plan()).reverse();
    return this.filter().size ? all.filter(u => this.filter().has(u.type)) : all;
  });
  daysLeft(date: string) {
    const today = new Date();
    return Math.round((Date.parse(date) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5);
  }
  dueText(d: number) {
    if (d === 0) return 'dziś';
    if (d < 0) return `${-d} ${-d === 1 ? 'dzień' : 'dni'} po terminie`;
    if (d > 60) return `za ${Math.round(d / 30.44)} mies.`;
    return `za ${d} ${d === 1 ? 'dzień' : 'dni'}`;
  }
  readonly labels = EVENT_LABELS;
  readonly icons = EVENT_ICONS;
  readonly colors = EVENT_COLORS;

  constructor() {
    // Reload when the route switches to another vehicle while this page stays mounted, or sync brought new data.
    effect(() => {
      const id = this.id();
      this.repo.dataVersion();
      untracked(() => this.load(id));
    });
  }

  // Ionic keeps pages alive in the stack, so reload each time we come back from the form.
  ionViewWillEnter() {
    this.load(this.id());
  }

  private async load(id: string) {
    this.items.set(await this.repo.timeline(id));
    this.pushWidget(id);
  }

  /** Home screen widget shows the last viewed vehicle: latest measured consumption and the average. */
  private pushWidget(id: string) {
    const v = this.vehicle();
    if (!v) return;
    const seg = this.segments();
    const last = this.items().find(e => seg.has(e.id)); // items are newest first
    const avg = this.stats().avgConsumption;
    const num = (n: number) => formatNumber(n, 'pl', '1.1-1');
    updateWidget({
      vehicleId: id,
      name: v.name,
      value: last ? `${num(seg.get(last.id)!.consumption)} l/100` : '—',
      detail: last
        ? `ostatnio ${formatDate(last.date, 'd MMM', 'pl')}${avg != null ? ` · średnio ${num(avg)}` : ''}`
        : 'brak pomiaru spalania',
    });
  }

  async remove(e: TimelineItem) {
    await this.repo.deleteEvent(e.id);
    this.items.update(list => list.filter(x => x.id !== e.id));
  }
}
