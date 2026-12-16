import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AlertController, IonButton, IonButtons, IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonItem,
  IonItemOption, IonItemOptions, IonItemSliding, IonLabel, IonList, IonText, IonTitle, IonToolbar,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { Vehicle } from '../core/models';

@Component({
  selector: 'app-vehicles',
  standalone: true,
  imports: [
    RouterLink, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent, IonList, IonItem,
    IonItemSliding, IonItemOptions, IonItemOption, IonLabel, IonFab, IonFabButton, IonText,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Tankopis</ion-title>
        <ion-buttons slot="end">
          <ion-button routerLink="/data" aria-label="Eksport i import"><ion-icon slot="icon-only" name="swap-vertical-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list>
        @for (v of repo.vehicles(); track v.id) {
          <ion-item-sliding>
            <ion-item [routerLink]="['/vehicle', v.id]" detail>
              <ion-icon slot="start" name="car-sport-outline" />
              <ion-label>
                <h2>{{ v.name }}</h2>
                <p>{{ subtitle(v) }}</p>
              </ion-label>
            </ion-item>
            <ion-item-options side="end">
              <ion-item-option color="danger" (click)="remove(v)">Usuń</ion-item-option>
            </ion-item-options>
          </ion-item-sliding>
        } @empty {
          <ion-text color="medium"><p class="ion-padding">Brak pojazdów. Dodaj pierwszy przyciskiem +.</p></ion-text>
        }
      </ion-list>
      <ion-fab slot="fixed" vertical="bottom" horizontal="end">
        <ion-fab-button (click)="add()" aria-label="Dodaj pojazd"><ion-icon name="add" /></ion-fab-button>
      </ion-fab>
    </ion-content>
  `,
})
export class VehiclesPage {
  readonly repo = inject(RepoService);
  private readonly alerts = inject(AlertController);

  subtitle(v: Vehicle) {
    return [v.make, v.model, v.plate].filter(Boolean).join(' · ');
  }

  async add() {
    const alert = await this.alerts.create({
      header: 'Nowy pojazd',
      inputs: [
        { name: 'name', placeholder: 'Nazwa (np. Octavia)' },
        { name: 'make', placeholder: 'Marka' },
        { name: 'model', placeholder: 'Model' },
        { name: 'plate', placeholder: 'Nr rejestracyjny' },
      ],
      buttons: [
        { text: 'Anuluj', role: 'cancel' },
        {
          text: 'Dodaj',
          handler: (d: Record<string, string>) => {
            if (!d['name']?.trim()) return false;
            const opt = (k: string) => d[k]?.trim() || null;
            this.repo.addVehicle({ name: d['name'].trim(), make: opt('make'), model: opt('model'), plate: opt('plate'), fuelType: null });
            return true;
          },
        },
      ],
    });
    await alert.present();
  }

  async remove(v: Vehicle) {
    const alert = await this.alerts.create({
      header: `Usunąć ${v.name}?`,
      message: 'Usunięte zostaną też wszystkie zdarzenia tego pojazdu.',
      buttons: [{ text: 'Anuluj', role: 'cancel' }, { text: 'Usuń', role: 'destructive', handler: () => this.repo.deleteVehicle(v.id) }],
    });
    await alert.present();
  }
}
