import { Component } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  add, carSportOutline, chevronDownOutline, createOutline, listOutline, speedometerOutline, timeOutline, walletOutline, clipboardOutline, constructOutline, ellipseOutline, ellipsisHorizontalOutline, flaskOutline, funnelOutline,
  hammerOutline, shieldCheckmarkOutline, statsChartOutline, swapVerticalOutline, trashOutline, waterOutline,
} from 'ionicons/icons';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [IonApp, IonRouterOutlet],
  template: `<ion-app><ion-router-outlet /></ion-app>`,
})
export class AppComponent {
  constructor() {
    addIcons({
      add, carSportOutline, chevronDownOutline, createOutline, listOutline, speedometerOutline, timeOutline, walletOutline, clipboardOutline, constructOutline, ellipseOutline, ellipsisHorizontalOutline, flaskOutline, funnelOutline,
      hammerOutline, shieldCheckmarkOutline, statsChartOutline, swapVerticalOutline, trashOutline, waterOutline,
    });
  }
}
