import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AlertController, NavController, IonButton, IonButtons, IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonItem,
  IonItemOption, IonItemOptions, IonItemSliding, IonLabel, IonList, IonTitle, IonToolbar,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { Vehicle } from '../core/models';
import { VehicleAvatarComponent } from './vehicle-avatar.component';
import { SyncButtonComponent } from './sync-button.component';

@Component({
  selector: 'app-vehicles',
  standalone: true,
  imports: [
    RouterLink, VehicleAvatarComponent, SyncButtonComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent, IonList, IonItem,
    IonItemSliding, IonItemOptions, IonItemOption, IonLabel, IonFab, IonFabButton,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Tankopis</ion-title>
        <ion-buttons slot="end">
          <app-sync-button />
          <ion-button routerLink="/data" aria-label="Dane i synchronizacja"><ion-icon slot="icon-only" name="swap-vertical-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list lines="none" class="list">
        @for (v of repo.vehicles(); track v.id; let i = $index) {
          <ion-item-sliding class="tk-card tk-anim tk-hover" [style.animation-delay.ms]="i * 40">
            <ion-item [routerLink]="['/vehicle', v.id]" detail>
              <app-vehicle-avatar slot="start" [vehicle]="v" />
              <ion-label>
                <h2><strong>{{ v.name }}</strong></h2>
                <p>{{ subtitle(v) }}</p>
              </ion-label>
            </ion-item>
            <ion-item-options side="end">
              <ion-item-option color="primary" (click)="edit(v)" aria-label="Edytuj"><ion-icon slot="icon-only" name="create-outline" /></ion-item-option>
              <ion-item-option color="danger" (click)="remove(v)" aria-label="Usuń"><ion-icon slot="icon-only" name="trash-outline" /></ion-item-option>
            </ion-item-options>
          </ion-item-sliding>
        } @empty {
          <div class="tk-empty tk-anim">
            <ion-icon name="car-sport-outline" />
            <p>Brak pojazdów.<br />Dodaj pierwszy przyciskiem +.</p>
          </div>
        }
      </ion-list>
      <ion-fab slot="fixed" vertical="bottom" horizontal="end">
        <ion-fab-button (click)="add()" aria-label="Dodaj pojazd"><ion-icon name="add" /></ion-fab-button>
      </ion-fab>
    </ion-content>
  `,
  styles: `
    .list { background: transparent; padding-top: 8px; }
    ion-item-sliding { overflow: hidden; }
    ion-item { --padding-start: 12px; --min-height: 72px; }
  `,
})
export class VehiclesPage {
  readonly repo = inject(RepoService);
  private readonly alerts = inject(AlertController);
  private readonly nav = inject(NavController);

  subtitle(v: Vehicle) {
    return [v.make, v.model, v.plate].filter(Boolean).join(' · ');
  }

  add() {
    this.nav.navigateForward('/vehicle/new');
  }

  edit(v: Vehicle) {
    this.nav.navigateForward(['/vehicle', v.id, 'edit']);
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
