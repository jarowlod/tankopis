import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonFab, IonFabButton, IonHeader, IonIcon, IonItem, IonItemOption,
  IonItemOptions, IonItemSliding, IonLabel, IonList, IonNote, IonText, IonTitle, IonToolbar,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { EVENT_ICONS, EVENT_LABELS, TimelineItem } from '../core/models';

@Component({
  selector: 'app-timeline',
  standalone: true,
  imports: [
    RouterLink, DatePipe, DecimalPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonIcon,
    IonContent, IonList, IonItem, IonItemSliding, IonItemOptions, IonItemOption, IonLabel, IonNote, IonFab, IonFabButton, IonText,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/" text="" /></ion-buttons>
        <ion-title>{{ vehicle()?.name }}</ion-title>
        <ion-buttons slot="end">
          <ion-button [routerLink]="['/vehicle', id(), 'stats']" aria-label="Statystyki"><ion-icon slot="icon-only" name="stats-chart-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list>
        @for (e of items(); track e.id) {
          <ion-item-sliding>
            <ion-item>
              <ion-icon slot="start" [name]="icons[e.type]" />
              <ion-label>
                <h2>{{ labels[e.type] }}</h2>
                <p>
                  {{ e.date | date: 'dd.MM.yyyy' }}
                  @if (e.odometer != null) { · {{ e.odometer | number: '1.0-0' }} km }
                  @if (e.liters != null) { · {{ e.liters | number: '1.0-2' }} l{{ e.fullTank ? '' : ' (niepełny)' }} }
                </p>
                @if (e.note) { <p>{{ e.note }}</p> }
              </ion-label>
              @if (e.cost != null) { <ion-note slot="end">{{ e.cost | number: '1.2-2' }} zł</ion-note> }
            </ion-item>
            <ion-item-options side="end">
              <ion-item-option color="danger" (click)="remove(e)">Usuń</ion-item-option>
            </ion-item-options>
          </ion-item-sliding>
        } @empty {
          <ion-text color="medium"><p class="ion-padding">Brak zdarzeń. Dodaj tankowanie przyciskiem +.</p></ion-text>
        }
      </ion-list>
      <ion-fab slot="fixed" vertical="bottom" horizontal="end">
        <ion-fab-button [routerLink]="['/vehicle', id(), 'event', 'new']" aria-label="Dodaj zdarzenie"><ion-icon name="add" /></ion-fab-button>
      </ion-fab>
    </ion-content>
  `,
})
export class TimelinePage {
  readonly id = input.required<string>();
  private readonly repo = inject(RepoService);
  readonly items = signal<TimelineItem[]>([]);
  readonly vehicle = computed(() => this.repo.vehicles().find(v => v.id === this.id()));
  readonly labels = EVENT_LABELS;
  readonly icons = EVENT_ICONS;

  // Ionic keeps pages alive in the stack, so reload each time we come back from the form.
  async ionViewWillEnter() {
    this.items.set(await this.repo.timeline(this.id()));
  }

  async remove(e: TimelineItem) {
    await this.repo.deleteEvent(e.id);
    this.items.update(list => list.filter(x => x.id !== e.id));
  }
}
