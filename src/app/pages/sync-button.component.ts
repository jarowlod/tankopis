import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { IonButton, IonIcon, IonSpinner } from '@ionic/angular/standalone';
import { SyncService } from '../core/sync.service';

/** Toolbar cloud showing the Google Drive sync state; a tap syncs now (and renews the Google sign-in if needed). */
@Component({
  selector: 'app-sync-button',
  standalone: true,
  imports: [IonButton, IonIcon, IonSpinner, DatePipe],
  template: `
    @if (sync.status() !== 'off') {
      <ion-button (click)="now()" [attr.aria-label]="label()" [title]="label()" [color]="color()">
        @if (sync.status() === 'syncing') { <ion-spinner slot="icon-only" name="crescent" /> }
        @else { <ion-icon slot="icon-only" [name]="icon()" /> }
      </ion-button>
    }
  `,
  styles: `ion-spinner { width: 20px; height: 20px; }`,
})
export class SyncButtonComponent {
  readonly sync = inject(SyncService);
  private readonly date = new DatePipe('pl');
  readonly icon = computed(() => ({
    idle: 'cloud-done-outline', offline: 'cloud-offline-outline', signin: 'alert-circle-outline', error: 'alert-circle-outline',
  } as Record<string, string>)[this.sync.status()] ?? 'cloud-outline');
  readonly color = computed(() => (['signin', 'error'].includes(this.sync.status()) ? 'warning' : undefined));
  readonly label = computed(() => {
    const last = this.sync.lastSync();
    const when = last ? `ostatnio ${this.date.transform(last, 'd MMM, HH:mm')}` : 'jeszcze nie';
    switch (this.sync.status()) {
      case 'syncing': return 'Synchronizacja z Google Drive…';
      case 'offline': return `Brak internetu, synchronizacja później (${when})`;
      case 'signin': return 'Sesja Google wygasła: dotknij, aby zsynchronizować';
      case 'error': return `Błąd synchronizacji: ${this.sync.message()}`;
      default: return `Zsynchronizowano z Google Drive (${when}). Dotknij, aby zsynchronizować teraz`;
    }
  });

  now() {
    this.sync.syncNow().catch(() => undefined);
  }
}
