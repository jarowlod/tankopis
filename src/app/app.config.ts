import { APP_INITIALIZER, ApplicationConfig, inject, LOCALE_ID, provideZoneChangeDetection } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localePl from '@angular/common/locales/pl';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';
import { routes } from './app.routes';
import { DbService } from './core/db.service';
import { RepoService } from './core/repo.service';
import { SyncService } from './core/sync.service';

registerLocaleData(localePl);

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    provideIonicAngular({}),
    { provide: LOCALE_ID, useValue: 'pl' },
    {
      provide: APP_INITIALIZER,
      multi: true,
      useFactory: () => {
        const db = inject(DbService);
        const repo = inject(RepoService);
        const sync = inject(SyncService);
        // Sync with Google Drive starts in the background and never delays opening the app.
        return () => db.init().then(() => repo.loadVehicles()).then(() => sync.start());
      },
    },
  ],
};
