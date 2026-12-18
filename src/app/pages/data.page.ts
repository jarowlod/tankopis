import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import {
  AlertController, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonListHeader,
  IonIcon, IonText, IonTitle, IonToolbar,
} from '@ionic/angular/standalone';
import { FirstSync, SyncService } from '../core/sync.service';
import { RepoService } from '../core/repo.service';
import { csvToRecords, eventsToCsv, parseBackup } from '../core/csv';
import { saveTextFile } from '../core/file';
import { DbService } from '../core/db.service';
import { readMojeauto } from '../core/mojeauto';
import { TimelineItem } from '../core/models';

@Component({
  selector: 'app-data',
  standalone: true,
  imports: [DatePipe, IonIcon, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonContent, IonList, IonListHeader, IonItem, IonLabel, IonText],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/" text="" /></ion-buttons>
        <ion-title>Dane i synchronizacja</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list>
        @if (sync.available) {
          <ion-list-header><ion-label>Konto Google (Dysk Google)</ion-label></ion-list-header>
          @if (sync.status() === 'off') {
            <ion-item button (click)="connect()">
              <ion-icon slot="start" name="logo-google" />
              <ion-label class="ion-text-wrap">Połącz z kontem Google
                <p>Dane trafiają do ukrytego folderu aplikacji na Twoim Dysku Google. Telefon i przeglądarka zalogowane tym samym kontem widzą te same dane.</p>
              </ion-label>
            </ion-item>
          } @else {
            <ion-item lines="none">
              <ion-icon slot="start" name="cloud-done-outline" />
              <ion-label class="ion-text-wrap">{{ sync.email() ?? 'Konto Google' }}
                <p>{{ syncText() }}</p>
                @if (sync.message()) { <p><ion-text color="warning">{{ sync.message() }}</ion-text></p> }
              </ion-label>
            </ion-item>
            <ion-item button (click)="syncNow()" [disabled]="sync.status() === 'syncing'">
              <ion-label>Synchronizuj teraz</ion-label>
            </ion-item>
            <ion-item button (click)="disconnect()"><ion-label>Odłącz konto Google<p>Dane zostają na tym urządzeniu i na Dysku</p></ion-label></ion-item>
          }
        }
        <ion-list-header><ion-label>Gdzie są dane</ion-label></ion-list-header>
        <ion-item lines="none"><ion-label class="ion-text-wrap"><p>{{ storageNote }}</p></ion-label></ion-item>
        <ion-list-header><ion-label>Eksport</ion-label></ion-list-header>
        <ion-item button (click)="exportJson()"><ion-label>Kopia zapasowa (JSON)<p>Wszystkie dane, do odtworzenia w aplikacji</p></ion-label></ion-item>
        <ion-item button (click)="exportCsv()"><ion-label>Zdarzenia (CSV)<p>Do arkusza kalkulacyjnego</p></ion-label></ion-item>
        <ion-list-header><ion-label>Import</ion-label></ion-list-header>
        <ion-item button (click)="jsonInput.click()"><ion-label>Przywróć kopię (JSON)<p>Zastępuje wszystkie obecne dane</p></ion-label></ion-item>
        <ion-item button (click)="csvInput.click()"><ion-label>Dodaj zdarzenia z CSV<p>Kolumny: vehicle;type;date;odometer;cost;liters;pricePerLiter;fullTank;note</p></ion-label></ion-item>
        <ion-item button (click)="maInput.click()"><ion-label>Import z aplikacji Moje auto (.dat)<p>Pojazdy, tankowania, serwisy i wydatki; ponowny import nie dubluje wpisów</p></ion-label></ion-item>
      </ion-list>
      <input #jsonInput type="file" accept="application/json,.json" hidden (change)="importJson(jsonInput)" />
      <input #maInput type="file" accept=".dat,application/zip,application/octet-stream" hidden (change)="importMojeauto(maInput)" />
      <input #csvInput type="file" accept="text/csv,.csv" hidden (change)="importCsv(csvInput)" />
      @if (status()) { <ion-text color="medium"><p class="ion-padding">{{ status() }}</p></ion-text> }
    </ion-content>
  `,
})
export class DataPage {
  private readonly repo = inject(RepoService);
  private readonly alerts = inject(AlertController);
  readonly status = signal('');
  readonly storageNote = inject(DbService).storageNote;
  readonly sync = inject(SyncService);
  private readonly date = new DatePipe('pl');

  syncText() {
    const last = this.sync.lastSync();
    if (this.sync.status() === 'syncing') return 'Synchronizacja…';
    if (this.sync.status() === 'offline') return 'Brak internetu: zmiany zostaną wysłane później.';
    return last ? `Ostatnia synchronizacja: ${this.date.transform(last, 'd MMM y, HH:mm')}` : 'Jeszcze nie zsynchronizowano.';
  }

  connect() {
    // No await before connect(): in the browser the Google popup must open within this tap.
    this.run(async () => {
      await this.sync.connect(() => this.askFirstSync());
      return this.sync.status() === 'off' ? '' : 'Połączono z kontem Google. Dane są zsynchronizowane.';
    });
  }

  syncNow() {
    this.run(async () => {
      await this.sync.syncNow();
      return 'Zsynchronizowano.';
    });
  }

  async disconnect() {
    const alert = await this.alerts.create({
      header: 'Odłączyć konto Google?',
      message: 'Synchronizacja zostanie wyłączona na tym urządzeniu. Dane zostają tutaj i na Dysku Google.',
      buttons: [
        { text: 'Anuluj', role: 'cancel' },
        { text: 'Odłącz', role: 'destructive', handler: () => this.run(async () => { await this.sync.disconnect(); return 'Konto Google odłączone.'; }) },
      ],
    });
    await alert.present();
  }

  /** Data exists both here and on Drive, and this device never synced with it. */
  private async askFirstSync(): Promise<FirstSync | null> {
    const alert = await this.alerts.create({
      header: 'Na Dysku Google są już dane',
      message: 'Na tym urządzeniu też są wpisy. Co zrobić?',
      buttons: [
        { text: 'Połącz jedne i drugie', role: 'merge' },
        { text: 'Użyj danych z Dysku (zastąp te)', role: 'remote' },
        { text: 'Użyj danych z tego urządzenia (zastąp na Dysku)', role: 'local' },
        { text: 'Anuluj', role: 'cancel' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'merge' || role === 'remote' || role === 'local' ? role : null;
  }

  private stamp = () => new Date().toISOString().slice(0, 10);

  async exportJson() {
    await this.run(async () => {
      await saveTextFile(`tankopis-${this.stamp()}.json`, JSON.stringify(await this.repo.exportAll(), null, 2), 'application/json');
      return 'Kopia zapasowa zapisana.';
    });
  }

  async exportCsv() {
    await this.run(async () => {
      const b = await this.repo.exportAll();
      const fuel = new Map(b.fuelEntries.map(f => [f.eventId, f]));
      const items: TimelineItem[] = b.events.map(e => ({ ...e, ...fuel.get(e.id), id: e.id }));
      await saveTextFile(`tankopis-${this.stamp()}.csv`, eventsToCsv(b.vehicles, items), 'text/csv');
      return `Wyeksportowano ${items.length} zdarzeń.`;
    });
  }

  async importJson(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const alert = await this.alerts.create({
      header: 'Przywrócić kopię?',
      message: 'Wszystkie obecne dane zostaną zastąpione danymi z pliku.',
      buttons: [
        { text: 'Anuluj', role: 'cancel' },
        {
          text: 'Przywróć',
          role: 'destructive',
          handler: () => this.run(async () => {
            const b = parseBackup(await file.text());
            await this.repo.replaceAll(b);
            return `Przywrócono ${b.vehicles.length} pojazdów i ${b.events.length} zdarzeń.`;
          }),
        },
      ],
    });
    await alert.present();
  }

  async importCsv(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await this.run(async () => {
      const r = csvToRecords(await file.text(), this.repo.vehicles());
      await this.repo.appendAll(r.vehicles, r.events, r.fuel);
      const skipped = r.skipped.length ? ` Pominięto błędne wiersze: ${r.skipped.join(', ')}.` : '';
      return `Dodano ${r.events.length} zdarzeń (nowe pojazdy: ${r.vehicles.length}).${skipped}`;
    });
  }

  async importMojeauto(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    await this.run(async () => {
      const r = await readMojeauto(file);
      const before = (await this.repo.exportAll()).events.length;
      await this.repo.appendAll(r.vehicles, r.events, r.fuel);
      const added = (await this.repo.exportAll()).events.length - before;
      const existed = r.events.length - added ? ` ${r.events.length - added} już było w Tankopisie.` : '';
      const skipped = r.skipped ? ` Pominięto nieobsługiwane: ${r.skipped}.` : '';
      return `Moje auto: dodano ${added} zdarzeń.${existed}${skipped}`;
    });
  }

  private async run(job: () => Promise<string>) {
    try {
      this.status.set(await job());
    } catch (e) {
      this.status.set(`Błąd: ${e instanceof Error ? e.message : e}`);
    }
  }
}
