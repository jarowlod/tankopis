import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NavController } from '@ionic/angular/standalone';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonList, IonSelect, IonSelectOption,
  IonTextarea, IonTitle, IonToggle, IonToolbar,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { EVENT_LABELS, EVENT_TYPES, EventType } from '../core/models';

@Component({
  selector: 'app-event-form',
  standalone: true,
  imports: [
    ReactiveFormsModule, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonContent, IonList, IonItem,
    IonInput, IonSelect, IonSelectOption, IonToggle, IonTextarea,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button [defaultHref]="'/vehicle/' + id()" text="" /></ion-buttons>
        <ion-title>{{ isFuel() ? 'Tankowanie' : 'Nowe zdarzenie' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <form [formGroup]="form" (ngSubmit)="save()">
        <ion-list>
          <ion-item>
            <ion-select label="Rodzaj" formControlName="type" interface="popover">
              @for (t of types; track t) { <ion-select-option [value]="t">{{ labels[t] }}</ion-select-option> }
            </ion-select>
          </ion-item>
          <ion-item><ion-input label="Data" labelPlacement="stacked" type="date" formControlName="date" /></ion-item>
          <ion-item><ion-input label="Przebieg (km)" labelPlacement="stacked" type="number" inputmode="numeric" min="0" formControlName="odometer" /></ion-item>
          @if (isFuel()) {
            <ion-item><ion-input label="Litry" labelPlacement="stacked" type="number" inputmode="decimal" step="any" min="0" formControlName="liters" errorText="Podaj ilość paliwa" /></ion-item>
            <ion-item><ion-input label="Cena za litr (zł)" labelPlacement="stacked" type="number" inputmode="decimal" step="any" min="0" formControlName="pricePerLiter" /></ion-item>
            <ion-item><ion-toggle formControlName="fullTank">Do pełna</ion-toggle></ion-item>
          }
          <ion-item>
            <ion-input label="Koszt (zł)" labelPlacement="stacked" type="number" inputmode="decimal" step="any" min="0" formControlName="cost"
              [helperText]="isFuel() ? 'Puste = litry × cena' : ''" />
          </ion-item>
          <ion-item><ion-textarea label="Notatka" labelPlacement="stacked" formControlName="note" autoGrow /></ion-item>
        </ion-list>
        <div class="ion-padding">
          <ion-button expand="block" type="submit" [disabled]="form.invalid">Zapisz</ion-button>
        </div>
      </form>
    </ion-content>
  `,
})
export class EventFormPage {
  readonly id = input.required<string>();
  private readonly repo = inject(RepoService);
  private readonly nav = inject(NavController);
  readonly types = EVENT_TYPES;
  readonly labels = EVENT_LABELS;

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

  private readonly type = toSignal(this.form.controls.type.valueChanges, { initialValue: this.form.controls.type.value });
  readonly isFuel = computed(() => this.type() === 'FUEL');

  constructor() {
    this.form.controls.type.valueChanges.subscribe(t => {
      const liters = this.form.controls.liters;
      t === 'FUEL' ? liters.enable() : liters.disable();
    });
  }

  async save() {
    const v = this.form.getRawValue();
    const n = (x: unknown) => (x === null || x === '' || x === undefined ? null : Number(x));
    const fuel = v.type === 'FUEL';
    const liters = n(v.liters);
    const price = n(v.pricePerLiter);
    const cost = n(v.cost) ?? (fuel && liters != null && price != null ? Math.round(liters * price * 100) / 100 : null);
    await this.repo.addEvent(
      { vehicleId: this.id(), type: v.type!, date: v.date!, odometer: n(v.odometer), cost, note: v.note?.trim() || null },
      fuel && liters != null ? { liters, pricePerLiter: price, fullTank: v.fullTank ? 1 : 0 } : undefined,
    );
    this.nav.back();
  }
}
