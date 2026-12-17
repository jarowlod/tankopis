import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  AlertController, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonList, IonSelect,
  IonSelectOption, IonTitle, IonToolbar, NavController,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { Vehicle } from '../core/models';
import { VehicleAvatarComponent } from './vehicle-avatar.component';
import { DEFAULT_PLAN, loadPlan, savePlan } from '../core/upcoming';

const FUEL_TYPES = ['Benzyna', 'Diesel', 'LPG', 'Hybryda', 'Elektryczny'];

/** Add (vehicle/new) or edit (vehicle/:id/edit) a vehicle; tiles at the top switch to another vehicle. */
@Component({
  selector: 'app-vehicle-form',
  standalone: true,
  imports: [
    ReactiveFormsModule, VehicleAvatarComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonContent,
    IonList, IonItem, IonInput, IonSelect, IonSelectOption, IonIcon,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="id() ? '/vehicle/' + id() : '/'" text="" /></ion-buttons>
        <ion-title>{{ id() ? 'Edycja pojazdu' : 'Nowy pojazd' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="tiles" role="radiogroup" aria-label="Pojazd">
        @for (v of repo.vehicles(); track v.id; let i = $index) {
          <button type="button" role="radio" class="tile tk-anim tk-press" [class.active]="v.id === id()" [attr.aria-checked]="v.id === id()"
            [style.animation-delay.ms]="i * 30" (click)="switchTo(v.id)">
            <app-vehicle-avatar [vehicle]="v" />
            <span>{{ v.name }}</span>
          </button>
        }
        <button type="button" class="tile tk-anim tk-press" [class.active]="!id()" (click)="switchTo(null)">
          <span class="tk-badge"><ion-icon name="add" /></span><span>Nowy</span>
        </button>
      </div>

      <div class="tk-card preview tk-anim">
        <app-vehicle-avatar class="big" [vehicle]="preview()" />
        <div>
          <h2>{{ preview().name || 'Nowy pojazd' }}</h2>
          <p>{{ [preview().make, preview().model, preview().plate].filter(present).join(' · ') || 'Uzupełnij dane poniżej' }}</p>
        </div>
      </div>

      <form [formGroup]="form" (ngSubmit)="save()">
        <ion-list lines="full" class="tk-card fields">
          <ion-item><ion-input label="Nazwa" labelPlacement="stacked" formControlName="name" placeholder="np. Octavia" errorText="Podaj nazwę" /></ion-item>
          <ion-item><ion-input label="Marka" labelPlacement="stacked" formControlName="make" placeholder="np. Skoda, VW, Toyota" /></ion-item>
          <ion-item><ion-input label="Model" labelPlacement="stacked" formControlName="model" /></ion-item>
          <ion-item><ion-input label="Nr rejestracyjny" labelPlacement="stacked" formControlName="plate" /></ion-item>
          <ion-item lines="none">
            <ion-select label="Paliwo" labelPlacement="stacked" formControlName="fuelType" interface="popover" placeholder="—">
              @for (f of fuelTypes; track f) { <ion-select-option [value]="f">{{ f }}</ion-select-option> }
            </ion-select>
          </ion-item>
        </ion-list>
        <h3 class="sect">Planowanie na osi czasu <small>0 wyłącza</small></h3>
        <ion-list lines="full" class="tk-card fields">
          <ion-item><ion-input label="Przegląd co (miesięcy)" labelPlacement="stacked" type="number" inputmode="numeric" min="0" formControlName="inspectionMonths" /></ion-item>
          <ion-item><ion-input label="Wymiana oleju co (miesięcy)" labelPlacement="stacked" type="number" inputmode="numeric" min="0" formControlName="oilMonths" /></ion-item>
          <ion-item lines="none"><ion-input label="Wymiana oleju co (km)" labelPlacement="stacked" type="number" inputmode="numeric" min="0" step="1000"
            formControlName="oilKm" helperText="Liczy się to, co wypadnie wcześniej: czas albo przebieg" /></ion-item>
        </ion-list>
        <div class="ion-padding">
          <ion-button expand="block" shape="round" type="submit" [disabled]="form.invalid">{{ id() ? 'Zapisz' : 'Dodaj pojazd' }}</ion-button>
          @if (id()) {
            <ion-button expand="block" shape="round" fill="clear" color="danger" (click)="remove()">
              <ion-icon slot="start" name="trash-outline" /> Usuń pojazd
            </ion-button>
          }
        </div>
      </form>
    </ion-content>
  `,
  styles: `
    .tiles { display: flex; gap: 10px; overflow-x: auto; padding: 16px; scrollbar-width: none; }
    .tile { all: unset; cursor: pointer; flex: none; width: 92px; display: flex; flex-direction: column; align-items: center; gap: 6px;
      padding: 12px 4px; border-radius: var(--tk-radius); font-size: 0.8rem; text-align: center; background: var(--ion-item-background, #fff);
      box-shadow: 0 2px 8px rgba(0,0,0,0.06); border: 2px solid transparent; }
    .tile span:last-child { max-width: 84px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tile.active { border-color: var(--ion-color-primary); background: color-mix(in srgb, var(--ion-color-primary) 8%, var(--ion-item-background, #fff)); font-weight: 600; }
    .tile:focus-visible { outline: 2px solid var(--ion-color-primary); }
    .preview { display: flex; align-items: center; gap: 16px; padding: 16px; }
    .preview h2 { margin: 0 0 4px; font-size: 1.2rem; }
    .preview p { margin: 0; color: var(--ion-color-medium); font-size: 0.9rem; }
    app-vehicle-avatar.big { width: 64px; height: 64px; font-size: 1.4rem; }
    .fields { padding: 4px 0; overflow: hidden; }
    .sect { margin: 18px 20px 0; font-size: 0.95rem; }
    .sect small { font-weight: 400; color: var(--ion-color-medium); margin-left: 6px; }
  `,
})
export class VehicleFormPage {
  /** Missing for a new vehicle. */
  readonly id = input<string>();
  readonly repo = inject(RepoService);
  private readonly nav = inject(NavController);
  private readonly alerts = inject(AlertController);
  readonly fuelTypes = FUEL_TYPES;
  readonly present = Boolean;

  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', Validators.required],
    make: [''],
    model: [''],
    plate: [''],
    fuelType: [''],
    inspectionMonths: [DEFAULT_PLAN.inspectionMonths, Validators.min(0)],
    oilMonths: [DEFAULT_PLAN.oilMonths, Validators.min(0)],
    oilKm: [DEFAULT_PLAN.oilKm, Validators.min(0)],
  });
  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  private readonly current = computed(() => this.repo.vehicles().find(v => v.id === this.id()));
  /** Live card at the top: logo/initials follow what is typed. */
  readonly preview = computed((): Vehicle => {
    const v = this.values();
    return { id: this.id() ?? '', name: v.name?.trim() ?? '', make: v.make?.trim() || null, model: v.model?.trim() || null,
      plate: v.plate?.trim() || null, fuelType: v.fuelType || null, createdAt: '' };
  });

  constructor() {
    effect(() => {
      const v = this.current();
      const plan = v ? loadPlan(v.id) : DEFAULT_PLAN;
      untracked(() => this.form.reset({ name: v?.name ?? '', make: v?.make ?? '', model: v?.model ?? '', plate: v?.plate ?? '', fuelType: v?.fuelType ?? '', ...plan }));
    });
  }

  switchTo(id: string | null) {
    if (id === (this.id() ?? null)) return;
    this.nav.navigateRoot(id ? ['/vehicle', id, 'edit'] : ['/vehicle', 'new'], { animationDirection: 'forward' });
  }

  async save() {
    const v = this.form.getRawValue();
    const opt = (s: string) => s.trim() || null;
    const data = { name: v.name.trim(), make: opt(v.make), model: opt(v.model), plate: opt(v.plate), fuelType: v.fuelType || null };
    const n = (x: unknown) => Math.max(0, Number(x) || 0);
    const plan = { inspectionMonths: n(v.inspectionMonths), oilMonths: n(v.oilMonths), oilKm: n(v.oilKm) };
    const current = this.current();
    if (current) {
      savePlan(current.id, plan);
      await this.repo.updateVehicle({ ...current, ...data });
      this.nav.navigateRoot(['/vehicle', current.id], { animationDirection: 'back' });
    } else {
      const added = await this.repo.addVehicle(data);
      savePlan(added.id, plan);
      this.nav.navigateRoot(['/vehicle', added.id], { animationDirection: 'forward' });
    }
  }

  async remove() {
    const v = this.current();
    if (!v) return;
    const alert = await this.alerts.create({
      header: `Usunąć ${v.name}?`,
      message: 'Usunięte zostaną też wszystkie zdarzenia tego pojazdu.',
      buttons: [
        { text: 'Anuluj', role: 'cancel' },
        { text: 'Usuń', role: 'destructive', handler: async () => { await this.repo.deleteVehicle(v.id); this.nav.navigateRoot('/'); } },
      ],
    });
    await alert.present();
  }
}
