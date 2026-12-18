import { Component, computed, effect, ElementRef, inject, input, OnInit, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonList, IonTextarea, IonTitle,
  IonSpinner, IonToggle, IonToolbar, NavController,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { Attachment, AttachmentKind, EVENT_COLORS, EVENT_ICONS, EVENT_LABELS, EVENT_TYPES, EventType, TimelineItem } from '../core/models';
import { shrinkImage } from '../core/image';
import { parseOdometer, parseReceipt, readText } from '../core/ocr';
import { FUEL_FIELDS, FuelField, solveFuel } from '../core/fuel-calc';
import { DictateButtonComponent } from './dictate-button.component';

const QUICK_TYPES = 5;

@Component({
  selector: 'app-event-form',
  standalone: true,
  imports: [
    ReactiveFormsModule, DatePipe, DecimalPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonContent,
    IonList, IonItem, IonInput, IonToggle, IonTextarea, IonIcon, IonSpinner, DictateButtonComponent,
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
            formControlName="odometer" (ionBlur)="acceptHint('odometer')" [placeholder]="previous()?.odometer ?? ''" />
            <app-dictate slot="end" [control]="form.controls.odometer" mode="number" label="Przebieg" /></ion-item>
          @if (isFuel()) {
            <ion-item [class.calculated]="calculated() === 'liters'"><ion-input label="Ilość (l)" labelPlacement="stacked" type="number"
              inputmode="decimal" step="any" min="0" formControlName="liters" (ionBlur)="acceptHint('liters')" [placeholder]="previous()?.liters ?? ''"
              [helperText]="calculated() === 'liters' ? 'wyliczone' : ''" />
            <app-dictate slot="end" [control]="form.controls.liters" mode="number" label="Ilość litrów" /></ion-item>
            <ion-item [class.calculated]="calculated() === 'pricePerLiter'"><ion-input label="Cena za litr (zł)" labelPlacement="stacked"
              type="number" inputmode="decimal" step="any" min="0" formControlName="pricePerLiter" (ionBlur)="acceptHint('pricePerLiter')" [placeholder]="previous()?.pricePerLiter ?? ''"
              [helperText]="calculated() === 'pricePerLiter' ? 'wyliczone' : ''" />
            <app-dictate slot="end" [control]="form.controls.pricePerLiter" mode="number" label="Cena za litr" /></ion-item>
          }
          <ion-item [class.calculated]="calculated() === 'cost'"><ion-input label="Koszt (zł)" labelPlacement="stacked" type="number"
            inputmode="decimal" step="any" min="0" formControlName="cost" (ionBlur)="acceptHint('cost')" [placeholder]="previous()?.cost ?? ''"
            [helperText]="calculated() === 'cost' ? 'wyliczone' : isFuel() ? 'Podaj dwie z trzech wartości, trzecia wyliczy się sama' : ''" />
            <app-dictate slot="end" [control]="form.controls.cost" mode="number" label="Koszt" /></ion-item>
          @if (isFuel()) {
            <ion-item><ion-toggle formControlName="fullTank">Do pełna</ion-toggle></ion-item>
          }
          <ion-item lines="none"><ion-textarea label="Notatka" labelPlacement="stacked" formControlName="note" autoGrow (ionBlur)="acceptHint('note')"
            [placeholder]="previous()?.note ?? ''" />
            <app-dictate slot="end" [control]="form.controls.note" mode="text" label="Notatka" /></ion-item>
        </ion-list>
        <div class="tk-card photos tk-anim">
          <div class="photos-head"><ion-icon name="camera-outline" /> Zdjęcia <small class="muted">odczytam z nich wartości</small></div>
          <div class="photo-actions">
            @for (k of photoKinds; track k.kind) {
              <div class="pgroup">
                <span><ion-icon [name]="k.icon" /> {{ k.label }}</span>
                <button type="button" class="pbtn" (click)="pick(k.kind, true)" [attr.aria-label]="k.label + ': zrób zdjęcie'"><ion-icon name="camera-outline" /></button>
                <button type="button" class="pbtn" (click)="pick(k.kind, false)" [attr.aria-label]="k.label + ': wybierz z galerii'"><ion-icon name="images-outline" /></button>
              </div>
            }
          </div>
          <input #camera type="file" accept="image/*" capture="environment" hidden (change)="onPhoto($event)" />
          <input #gallery type="file" accept="image/*" hidden (change)="onPhoto($event)" />
          @if (ocrBusy()) { <p class="ocr-status"><ion-spinner name="dots" /> Odczytuję tekst ze zdjęcia…</p> }
          @if (suggestion(); as sg) {
            <div class="ocr-hint tk-anim">
              <span><ion-icon name="sparkles-outline" /> Odczytano: <b>{{ sg.label }}</b></span>
              <span class="ocr-btns">
                <ion-button size="small" shape="round" (click)="applySuggestion()">Wstaw</ion-button>
                <ion-button size="small" fill="clear" (click)="suggestion.set(null)">Pomiń</ion-button>
              </span>
            </div>
          }
          @if (ocrNote()) { <p class="ocr-status muted">{{ ocrNote() }}</p> }
          @if (photos().length) {
            <div class="thumbs">
              @for (p of photos(); track p.id) {
                <figure class="thumb tk-anim">
                  <button type="button" class="open" (click)="viewer.set(p.data)" [attr.aria-label]="'Pokaż zdjęcie: ' + kindLabel(p.kind)"><img [src]="p.data" alt="" /></button>
                  <figcaption>{{ kindLabel(p.kind) }}</figcaption>
                  <button type="button" class="del" (click)="removePhoto(p)" aria-label="Usuń zdjęcie"><ion-icon name="trash-outline" /></button>
                </figure>
              }
            </div>
          }
        </div>
        <div class="ion-padding">
          <ion-button expand="block" shape="round" type="submit" [disabled]="form.invalid || ocrBusy()">Zapisz</ion-button>
        </div>
      </form>
      @if (viewer(); as v) {
        <button type="button" class="viewer" (click)="viewer.set(null)" aria-label="Zamknij podgląd"><img [src]="v" alt="Zdjęcie" /></button>
      }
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
    .photos { padding: 12px 16px; }
    .photos-head { display: flex; align-items: center; gap: 8px; font-weight: 600; margin-bottom: 10px; }
    .photos-head small { font-weight: 400; }
    .photo-actions { display: flex; flex-wrap: wrap; gap: 10px; }
    .pgroup { display: flex; align-items: center; gap: 6px; padding: 4px 4px 4px 12px; border-radius: 999px; font-size: 0.85rem;
      background: color-mix(in srgb, var(--ion-color-primary) 8%, transparent); }
    .pgroup > span { display: inline-flex; align-items: center; gap: 6px; margin-right: 4px; }
    .pbtn { all: unset; cursor: pointer; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; font-size: 18px;
      background: var(--ion-color-primary); color: #fff; transition: transform .15s, filter .15s; }
    .pbtn:hover { transform: translateY(-2px); filter: brightness(1.1); }
    .pbtn:active { transform: scale(0.92); }
    .pbtn:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    .ocr-status { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; margin: 10px 0 0; }
    .ocr-hint { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; margin-top: 10px; padding: 8px 12px;
      border-radius: 12px; background: color-mix(in srgb, var(--ion-color-primary) 12%, transparent); font-size: 0.9rem; }
    .ocr-hint > span:first-child { display: inline-flex; align-items: center; gap: 6px; }
    .thumbs { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; }
    .thumb { position: relative; margin: 0; width: 92px; }
    .thumb .open { all: unset; cursor: zoom-in; display: block; }
    .thumb img { width: 92px; height: 92px; object-fit: cover; border-radius: 12px; display: block; box-shadow: 0 2px 8px rgba(0,0,0,0.12);
      transition: transform .15s; }
    .thumb .open:hover img { transform: scale(1.04); }
    .thumb figcaption { font-size: 0.72rem; color: var(--ion-color-medium); text-align: center; margin-top: 3px; }
    .thumb .del { all: unset; cursor: pointer; position: absolute; top: -6px; right: -6px; width: 26px; height: 26px; display: grid; place-items: center;
      border-radius: 50%; background: var(--ion-color-danger); color: #fff; font-size: 14px; box-shadow: 0 1px 4px rgba(0,0,0,0.2); }
    .viewer { all: unset; position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; background: rgba(0,0,0,0.85);
      cursor: zoom-out; animation: tk-fade .2s ease both; }
    .viewer img { max-width: 96vw; max-height: 92vh; border-radius: 8px; }
    @keyframes tk-fade { from { opacity: 0; } }
    .muted { color: var(--ion-color-medium); }
  `,
})
export class EventFormPage implements OnInit {
  readonly id = input.required<string>();
  /** Set when editing an existing event (route vehicle/:id/event/:eventId). */
  readonly eventId = input<string>();
  /** ?type= from a planned event on the timeline: preselects the category of a new entry. */
  readonly presetType = input<string | undefined>(undefined, { alias: 'type' });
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

  readonly photoKinds = [
    { kind: 'RECEIPT' as const, label: 'Paragon / faktura', icon: 'receipt-outline' },
    { kind: 'ODOMETER' as const, label: 'Licznik', icon: 'speedometer-outline' },
  ];
  /** Photos shown in the form; `fresh` ones are saved with the event, removed old ones are deleted then. */
  readonly photos = signal<(Omit<Attachment, 'eventId'> & { fresh?: boolean })[]>([]);
  private removedPhotos: string[] = [];
  readonly viewer = signal<string | null>(null);
  readonly ocrBusy = signal(false);
  readonly ocrNote = signal('');
  readonly suggestion = signal<{ label: string; apply: () => void } | null>(null);
  private pendingKind: AttachmentKind = 'RECEIPT';
  private readonly camera = viewChild.required<ElementRef<HTMLInputElement>>('camera');
  private readonly gallery = viewChild.required<ElementRef<HTMLInputElement>>('gallery');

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
    const preset = this.presetType() as EventType | undefined;
    if (!eventId && preset && EVENT_TYPES.includes(preset)) this.form.controls.type.setValue(preset);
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
    this.photos.set(await this.repo.attachments(eventId));
  }

  kindLabel(k: AttachmentKind) {
    return k === 'ODOMETER' ? 'Licznik' : k === 'RECEIPT' ? 'Paragon' : 'Zdjęcie';
  }

  pick(kind: AttachmentKind, useCamera: boolean) {
    this.pendingKind = kind;
    (useCamera ? this.camera() : this.gallery()).nativeElement.click();
  }

  async onPhoto(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const kind = this.pendingKind;
    this.suggestion.set(null);
    this.ocrNote.set('');
    let data: string;
    try {
      data = await shrinkImage(file);
    } catch (e) {
      this.ocrNote.set((e as Error).message);
      return;
    }
    this.photos.update(list => [...list, { id: crypto.randomUUID(), kind, mime: 'image/jpeg', data, createdAt: new Date().toISOString(), fresh: true }]);
    this.ocrBusy.set(true);
    try {
      const text = await readText(data, kind === 'ODOMETER');
      this.suggest(kind, text);
    } catch {
      this.ocrNote.set('Nie udało się uruchomić odczytu tekstu. Zdjęcie jest dołączone, wartości wpisz ręcznie.');
    } finally {
      this.ocrBusy.set(false);
    }
  }

  /** OCR result becomes a suggestion; the form changes only after "Wstaw". */
  private suggest(kind: AttachmentKind, text: string) {
    const c = this.form.controls;
    const fmt = (n: number, d = 2) => n.toLocaleString('pl-PL', { maximumFractionDigits: d });
    if (kind === 'ODOMETER') {
      const km = parseOdometer(text, this.previous()?.odometer);
      if (km == null) return this.ocrNote.set('Nie rozpoznałem przebiegu na zdjęciu. Zdjęcie jest dołączone.');
      return this.suggestion.set({ label: `${fmt(km, 0)} km`, apply: () => c.odometer.setValue(km) });
    }
    const r = parseReceipt(text);
    const fuel = this.isFuel();
    const parts = [
      fuel && r.liters != null ? `${fmt(r.liters)} l` : '',
      fuel && r.pricePerLiter != null ? `${fmt(r.pricePerLiter, 3)} zł/l` : '',
      r.cost != null ? `${fmt(r.cost)} zł` : '',
    ].filter(Boolean);
    if (!parts.length) return this.ocrNote.set('Nie znalazłem kwoty ani litrów na zdjęciu. Zdjęcie jest dołączone.');
    this.suggestion.set({
      label: parts.join(' · '),
      apply: () => {
        // Two of the three fuel values are enough; the calculator fills in the third.
        if (fuel && r.liters != null) c.liters.setValue(r.liters);
        if (fuel && r.pricePerLiter != null && (r.liters == null || r.cost == null)) c.pricePerLiter.setValue(r.pricePerLiter);
        if (r.cost != null) c.cost.setValue(r.cost);
      },
    });
  }

  applySuggestion() {
    this.suggestion()?.apply();
    this.suggestion.set(null);
  }

  removePhoto(p: { id: string; fresh?: boolean }) {
    if (!p.fresh) this.removedPhotos.push(p.id);
    this.photos.update(list => list.filter(x => x.id !== p.id));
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
    const photos = { add: this.photos().filter(p => p.fresh).map(({ fresh, ...p }) => p), remove: this.removedPhotos };
    await (editing ? this.repo.updateEvent(editing.id, event, fuelEntry, photos) : this.repo.addEvent(event, fuelEntry, photos));
    this.nav.back();
  }
}

/** ion-input type=number may hand over strings; empty -> null. */
function num(x: unknown): number | null {
  return x === null || x === undefined || x === '' ? null : Number(x);
}
