import { Component, computed, input } from '@angular/core';
import { Vehicle } from '../core/models';
import { brandLogo, initials } from '../core/brands';

/** Brand logo if we know the make, otherwise the vehicle's initials. */
@Component({
  selector: 'app-vehicle-avatar',
  standalone: true,
  template: `
    @if (logo(); as src) {
      <img [src]="src" [alt]="vehicle().make" />
    } @else {
      <span aria-hidden="true">{{ letters() }}</span>
    }
  `,
  styles: `
    :host { display: inline-grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; flex: none; overflow: hidden;
      background: #fff; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.12); }
    :host(.initials) { background: var(--tk-gradient); color: #fff; font-weight: 700; }
    img { width: 78%; height: 78%; object-fit: contain; }
  `,
  host: { '[class.initials]': '!logo()' },
})
export class VehicleAvatarComponent {
  readonly vehicle = input.required<Vehicle>();
  // Fall back to the first word of the name, so a vehicle called "Skoda Octavia" gets a logo too.
  readonly logo = computed(() => brandLogo(this.vehicle().make) ?? brandLogo(this.vehicle().name.split(/\s+/)[0]));
  readonly letters = computed(() => initials(this.vehicle().name));
}
