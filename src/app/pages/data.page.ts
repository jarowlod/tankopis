import { Component, inject, signal } from '@angular/core';
import {
  AlertController, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonListHeader,
  IonText, IonTitle, IonToolbar,
} from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { csvToRecords, eventsToCsv, parseBackup } from '../core/csv';
import { saveTextFile } from '../core/file';
import { DbService } from '../core/db.service';
import { readMojeauto } from '../core/mojeauto';
import { TimelineItem } from '../core/models';

@Component({
  selector: 'app-data',
  standalone: true,
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonContent, IonList, IonListHeader, IonItem, IonLabel, IonText],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/" text="" /></ion-buttons>
        <ion-title>Eksport i import</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list>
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
