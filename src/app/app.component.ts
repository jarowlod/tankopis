import { Component, effect, inject, NgZone, signal } from '@angular/core';
import { listenWidgetRoutes } from './core/widget';
import { IonApp, IonIcon, IonRouterOutlet, NavController } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  add, calendarOutline, cameraOutline, imagesOutline, receiptOutline, sparklesOutline, carSportOutline, contractOutline, expandOutline, chevronDownOutline, createOutline, listOutline, speedometerOutline, timeOutline, walletOutline, clipboardOutline, constructOutline, ellipseOutline, ellipsisHorizontalOutline, flaskOutline, funnelOutline,
  hammerOutline, shieldCheckmarkOutline, statsChartOutline, swapVerticalOutline, trashOutline, waterOutline,
  cloudDoneOutline, cloudOfflineOutline, cloudUploadOutline, cloudOutline, alertCircleOutline, logoGoogle, mic, micOutline,
} from 'ionicons/icons';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [IonApp, IonRouterOutlet, IonIcon],
  template: `
    <ion-app><ion-router-outlet /></ion-app>
    <button type="button" class="tk-width-toggle" (click)="wide.set(!wide())" [attr.aria-pressed]="wide()"
      [attr.aria-label]="wide() ? 'Węższy widok' : 'Pełna szerokość'" [title]="wide() ? 'Węższy widok' : 'Pełna szerokość'">
      <ion-icon [name]="wide() ? 'contract-outline' : 'expand-outline'" />
    </button>
  `,
})
export class AppComponent {
  /** Browser only: full-width layout instead of the centered column, remembered between visits. */
  readonly wide = signal(localStorage.getItem('tk-wide') === '1');

  constructor() {
    const nav = inject(NavController);
    const zone = inject(NgZone);
    listenWidgetRoutes(route => zone.run(() => nav.navigateRoot(route)));
    effect(() => {
      document.body.classList.toggle('tk-wide', this.wide());
      localStorage.setItem('tk-wide', this.wide() ? '1' : '0');
    });
    addIcons({
      add, calendarOutline, cameraOutline, imagesOutline, receiptOutline, sparklesOutline, carSportOutline, contractOutline, expandOutline, chevronDownOutline, createOutline, listOutline, speedometerOutline, timeOutline, walletOutline, clipboardOutline, constructOutline, ellipseOutline, ellipsisHorizontalOutline, flaskOutline, funnelOutline,
      hammerOutline, shieldCheckmarkOutline, statsChartOutline, swapVerticalOutline, trashOutline, waterOutline,
      cloudDoneOutline, cloudOfflineOutline, cloudUploadOutline, cloudOutline, alertCircleOutline, logoGoogle, mic, micOutline,
    });
  }
}
