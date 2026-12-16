import { Component, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import {
  IonBackButton, IonButtons, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonContent, IonHeader, IonItem, IonLabel,
  IonList, IonNote, IonTitle, IonToolbar,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { EVENT_LABELS, EVENT_TYPES, TimelineItem } from '../core/models';
import { computeStats } from '../core/stats';

@Component({
  selector: 'app-stats',
  standalone: true,
  imports: [
    DecimalPipe, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonCard, IonCardHeader, IonCardTitle,
    IonCardContent, IonList, IonItem, IonLabel, IonNote,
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
      <ion-list>
        <ion-item><ion-label>Średnie spalanie</ion-label>
          <ion-note slot="end">{{ s.avgConsumption != null ? (s.avgConsumption | number: '1.1-1') + ' l/100 km' : 'za mało danych' }}</ion-note></ion-item>
        <ion-item><ion-label>Koszt na 100 km</ion-label>
          <ion-note slot="end">{{ s.costPer100km != null ? (s.costPer100km | number: '1.2-2') + ' zł' : '—' }}</ion-note></ion-item>
        <ion-item><ion-label>Przejechany dystans</ion-label>
          <ion-note slot="end">{{ s.distance != null ? (s.distance | number: '1.0-0') + ' km' : '—' }}</ion-note></ion-item>
        <ion-item><ion-label>Tankowania</ion-label>
          <ion-note slot="end">{{ s.fillUps }} · {{ s.liters | number: '1.0-1' }} l</ion-note></ion-item>
        <ion-item><ion-label><strong>Koszty razem</strong></ion-label>
          <ion-note slot="end"><strong>{{ s.totalCost | number: '1.2-2' }} zł</strong></ion-note></ion-item>
      </ion-list>
      <ion-card>
        <ion-card-header><ion-card-title>Koszty wg rodzaju</ion-card-title></ion-card-header>
        <ion-card-content>
          <ion-list lines="none">
            @for (t of types; track t) {
              @if (s.costByType[t]) {
                <ion-item><ion-label>{{ labels[t] }}</ion-label><ion-note slot="end">{{ s.costByType[t] | number: '1.2-2' }} zł</ion-note></ion-item>
              }
            }
          </ion-list>
        </ion-card-content>
      </ion-card>
      <p class="ion-padding-horizontal"><small>Spalanie liczone metodą „od pełna do pełna”: potrzeba co najmniej dwóch tankowań do pełna z przebiegiem.</small></p>
    </ion-content>
  `,
})
export class StatsPage {
  readonly id = input.required<string>();
  private readonly repo = inject(RepoService);
  private readonly items = signal<TimelineItem[]>([]);
  readonly stats = computed(() => computeStats(this.items()));
  readonly vehicle = computed(() => this.repo.vehicles().find(v => v.id === this.id()));
  readonly types = EVENT_TYPES;
  readonly labels = EVENT_LABELS;

  async ionViewWillEnter() {
    this.items.set(await this.repo.timeline(this.id()));
  }
}
