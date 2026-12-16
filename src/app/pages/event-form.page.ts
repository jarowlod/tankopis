import { Component, computed, effect, inject, input, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonList, IonTextarea, IonTitle,
  IonToggle, IonToolbar, NavController,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { EVENT_COLORS, EVENT_ICONS, EVENT_LABELS, EVENT_TYPES, EventType, TimelineItem } from '../core/models';
import { FUEL_FIELDS, FuelField, solveFuel } from '../core/fuel-calc';

const QUICK_TYPES = 5;

@Component({
  selector: 'app-event-form',
  standalone: true,
  imports: [
    ReactiveFormsModule, DatePipe, DecimalPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonContent,
    IonList, IonItem, IonInput, IonToggle, IonTextarea, IonIcon,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="'/vehicle/' + id()" text="" /></ion-buttons>
        <ion-title>{{ eventId() ? 'Edycja: ' : '' }}{{ labels[type()] }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <form [formGroup]="form" (ngSubmit)="save()">
        <div class="cats" role="radiogroup" aria-label="Rodzaj operacji">
          @for (t of visibleTypes(); track t; let i = $index) {
            <button type="button" role="radio" class="cat tk-anim" [class.active]="type() === t" [attr.aria-checked]="type() === t"
              [style.--cat]="colors[t]" [style.animation-delay.ms]="i * 30" (click)="form.controls.type.setValue(t)">
              <span class="tk-badge"><ion-icon [name]="icons[t]" /></span>
              <span>{{ labels[t] }}</span>
            </button>
          }
          @if (!showAll()) {
            <button type="button" class="cat more" (click)="showAll.set(true)">
              <span class="tk-badge"><ion-icon name="ellipsis-horizontal-outline" /></span><span>Więcej</span>
            </button>
          }
        </div>

        @if (previous(); as p) {
          <div class="tk-card prev tk-anim" [style.--cat]="colors[type()]">
            <div class="prev-head"><ion-icon name="time-outline" /> Poprzednio: {{ p.date | date: 'd MMMM yyyy' }}</div>
            <div class="chips">
              @if (p.odometer != null) { <span>{{ p.odometer | number: '1.0-0' }} km</span> }
              @if (p.liters != null) { <span>{{ p.liters | number: '1.0-2' }} l</span> }
              @if (p.pricePerLiter != null) { <span>{{ p.pricePerLiter | number: '1.2-3' }} zł/l</span> }
              @if (p.cost != null) { <span>{{ p.cost | number: '1.2-2' }} zł</span> }
              @if (sinceLast() != null) { <span class="hl">+{{ sinceLast() | number: '1.0-0' }} km od tamtej pory</span> }
            </div>
            @if (p.note) { <div class="prev-note">„{{ p.note }}”</div> }
          </div>
        }

        <ion-list lines="full" class="tk-card fields">
          <ion-item><ion-input label="Data" labelPlacement="stacked" type="date" formControlName="date" /></ion-item>
          <ion-item><ion-input label="Przebieg (km)" labelPlacement="stacked" type="number" inputmode="numeric" min="0"
            formControlName="odometer" (ionBlur)="acceptHint('odometer')" [placeholder]="previous()?.odometer ?? ''" /></ion-item>
          @if (isFuel()) {
            <ion-item [class.calculated]="calculated() === 'liters'"><ion-input label="Ilość (l)" labelPlacement="stacked" type="number"
              inputmode="decimal" step="any" min="0" formControlName="liters" (ionBlur)="acceptHint('liters')" [placeholder]="previous()?.liters ?? ''"
              [helperText]="calculated() === 'liters' ? 'wyliczone' : ''" /></ion-item>
            <ion-item [class.calculated]="calculated() === 'pricePerLiter'"><ion-input label="Cena za litr (zł)" labelPlacement="stacked"
              type="number" inputmode="decimal" step="any" min="0" formControlName="pricePerLiter" (ionBlur)="acceptHint('pricePerLiter')" [placeholder]="previous()?.pricePerLiter ?? ''"
              [helperText]="calculated() === 'pricePerLiter' ? 'wyliczone' : ''" /></ion-item>
          }
          <ion-item [class.calculated]="calculated() === 'cost'"><ion-input label="Koszt (zł)" labelPlacement="stacked" type="number"
            inputmode="decimal" step="any" min="0" formControlName="cost" (ionBlur)="acceptHint('cost')" [placeholder]="previous()?.cost ?? ''"
            [helperText]="calculated() === 'cost' ? 'wyliczone' : isFuel() ? 'Podaj dwie z trzech wartości, trzecia wyliczy się sama' : ''" /></ion-item>
          @if (isFuel()) {
            <ion-item><ion-toggle formControlName="fullTank">Do pełna</ion-toggle></ion-item>
          }
          <ion-item lines="none"><ion-textarea label="Notatka" labelPlacement="stacked" formControlName="note" autoGrow (ionBlur)="acceptHint('note')"
            [placeholder]="previous()?.note ?? ''" /></ion-item>
        </ion-list>
        <div class="ion-padding">
          <ion-button expand="block" shape="round" type="submit" [disabled]="form.invalid">Zapisz</ion-button>
        </div>
      </form>
    </ion-content>
  `,
  styles: `
    .cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 10px; padding: 16px; }
    .cat { all: unset; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 4px;
      border-radius: var(--tk-radius); font-size: 0.8rem; text-align: center; background: var(--ion-item-background, #fff);
      box-shadow: 0 2px 8px rgba(0,0,0,0.06); border: 2px solid transparent; transition: transform .15s, border-color .15s, background .15s; }
    .cat:focus-visible { outline: 2px solid var(--ion-color-primary); }
    .cat:active { transform: scale(0.96); }
    .cat .tk-badge { background: color-mix(in srgb, var(--cat) 15%, transparent); color: var(--cat); box-shadow: none; transition: all .15s; }
    .cat.active { border-color: var(--cat); background: color-mix(in srgb, var(--cat) 8%, var(--ion-item-background, #fff)); font-weight: 600; }
    .cat.active .tk-badge { background: var(--cat); color: #fff; transform: scale(1.08); }
    .cat.more { --cat: var(--ion-color-medium); }
    .prev { padding: 12px 16px; border-left: 5px solid var(--cat); }
    .prev-head { display: flex; align-items: center; gap: 6px; font-size: 0.85rem; color: var(--ion-color-medium); margin-bottom: 8px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .chips span { padding: 4px 10px; border-radius: 999px; font-size: 0.85rem; font-weight: 600;
      background: color-mix(in srgb, var(--cat) 12%, transparent); }
    .chips .hl { background: var(--cat); color: #fff; }
    .prev-note { margin-top: 8px; font-style: italic; font-size: 0.85rem; }
    .fields { padding: 4px 0; overflow: hidden; }
    .calculated { --background: color-mix(in srgb, var(--ion-color-primary) 8%, transparent); }
  `,
})
export class EventFormPage implements OnInit {
  readonly id = input.required<string>();
  /** Set when editing an existing event (route vehicle/:id/event/:eventId). */
  readonly eventId = input<string>();
  private readonly editing = signal<TimelineItem | null>(null);
  private readonly repo = inject(RepoService);
  private readonly nav = inject(NavController);
  readonly labels = EVENT_LABELS;
  readonly icons = EVENT_ICONS;
  readonly colors = EVENT_COLORS;

  readonly form = inject(FormBuilder).group({
    type: ['FUEL' as EventType, Validators.required],
    date: [new Date().toISOString().slice(0, 10), Validators.required],
    odometer: [null as number | null, Validators.min(0)],
    liters: [null as number | null, [Validators.required, Validators.min(0.01)]],
    pricePerLiter: [null as number | null, Validators.min(0)],
    fullTank: [true],
    cost: [null as number | null, Validators.min(0)],
    note: [''],
  });

  readonly type = toSignal(this.form.controls.type.valueChanges, { initialValue: this.form.controls.type.value! }) as () => EventType;
  readonly isFuel = computed(() => this.type() === 'FUEL');
  readonly showAll = signal(false);
  readonly visibleTypes = computed(() =>
    this.showAll() || EVENT_TYPES.indexOf(this.type()) >= QUICK_TYPES ? EVENT_TYPES : EVENT_TYPES.slice(0, QUICK_TYPES));

  readonly previous = signal<TimelineItem | null>(null);
  private readonly odometer = toSignal(this.form.controls.odometer.valueChanges, { initialValue: null });
  readonly sinceLast = computed(() => {
    const now = num(this.odometer());
    const before = this.previous()?.odometer;
    return now != null && before != null && now > before ? now - before : null;
  });

  /** Fuel fields in the order the user last typed them; the newest two drive the third. */
  private recent: FuelField[] = [];
  readonly calculated = signal<FuelField | null>(null);

  constructor() {
    this.form.controls.type.valueChanges.subscribe(t => {
      const liters = this.form.controls.liters;
      t === 'FUEL' ? liters.enable() : liters.disable();
    });
    effect(() => {
      const [id, type, editing] = [this.id(), this.type(), this.editing()];
      if (this.eventId() && !editing) return; // wait until the edited event is loaded
      this.repo.lastEvent(id, type, editing ?? undefined).then(p => this.previous.set(p));
    });
    for (const f of FUEL_FIELDS) {
      this.form.controls[f].valueChanges.subscribe(v => this.onFuelInput(f, num(v)));
    }
  }

  async ngOnInit() {
    const eventId = this.eventId();
    if (!eventId) return;
    const e = await this.repo.getEvent(eventId);
    if (!e) return this.nav.back();
    const c = this.form.controls;
    c.type.setValue(e.type);
    this.form.patchValue({ date: e.date, odometer: e.odometer, liters: e.liters ?? null, pricePerLiter: e.pricePerLiter ?? null,
      fullTank: e.fullTank !== 0, cost: e.cost, note: e.note ?? '' }, { emitEvent: false });
    // Editing liters then recalculates cost at the kept price, like a fresh entry.
    this.recent = FUEL_FIELDS.filter(f => f !== 'liters' && num(c[f].value) != null).reverse();
    this.editing.set(e);
  }

  /** Leaving an empty field keeps the suggestion shown in it (the previous operation's value) as if typed. */
  acceptHint(field: 'odometer' | 'liters' | 'pricePerLiter' | 'cost' | 'note') {
    const control = this.form.controls[field];
    const hint = this.previous()?.[field];
    if ((control.value == null || control.value === '') && hint != null) control.setValue(hint as never);
  }

  private onFuelInput(field: FuelField, value: number | null) {
    if (!this.isFuel()) return;
    this.recent = this.recent.filter(f => f !== field);
    if (value != null) this.recent.push(field);
    if (this.calculated() === field) this.calculated.set(null);
    const c = this.form.controls;
    const r = solveFuel({ liters: num(c.liters.value), pricePerLiter: num(c.pricePerLiter.value), cost: num(c.cost.value) }, this.recent);
    if (!r) return;
    this.recent = this.recent.filter(f => f !== r.field);
    c[r.field].setValue(r.value, { emitEvent: false });
    this.calculated.set(r.field);
  }

  async save() {
    const v = this.form.getRawValue();
    const fuel = v.type === 'FUEL';
    const liters = num(v.liters);
    const event = { vehicleId: this.id(), type: v.type!, date: v.date!, odometer: num(v.odometer), cost: num(v.cost), note: v.note?.trim() || null };
    const fuelEntry = fuel && liters != null ? { liters, pricePerLiter: num(v.pricePerLiter), fullTank: v.fullTank ? 1 : 0 } : undefined;
    const editing = this.editing();
    await (editing ? this.repo.updateEvent(editing.id, event, fuelEntry) : this.repo.addEvent(event, fuelEntry));
    this.nav.back();
  }
}

/** ion-input type=number may hand over strings; empty -> null. */
function num(x: unknown): number | null {
  return x === null || x === undefined || x === '' ? null : Number(x);
}
