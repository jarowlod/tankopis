import { Component, inject, input, OnDestroy, signal } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { IonIcon, ToastController } from '@ionic/angular/standalone';
import { appendDictation, firstNumber, listen, SpeechError, speechSupported, stopListening } from '../core/speech';

/**
 * Microphone button that dictates into a form control (Web Speech API, pl-PL).
 * Renders nothing when the browser cannot recognise speech.
 *
 *   <ion-item>
 *     <ion-input formControlName="cost" ... />
 *     <app-dictate slot="end" [control]="form.controls.cost" mode="number" label="Koszt" />
 *   </ion-item>
 */
@Component({
  selector: 'app-dictate',
  standalone: true,
  imports: [IonIcon],
  host: { '[style.display]': "supported ? null : 'none'" },
  template: `
    @if (supported) {
      <button type="button" class="mic" [class.on]="listening()" (click)="toggle()" [attr.aria-pressed]="listening()"
        [attr.aria-label]="(listening() ? 'Zatrzymaj dyktowanie: ' : 'Podyktuj: ') + label()" [title]="listening() ? 'Słucham…' : 'Podyktuj'">
        <ion-icon [name]="listening() ? 'mic' : 'mic-outline'" />
      </button>
    }
  `,
  styles: `
    :host { display: flex; align-self: center; }
    .mic { all: unset; cursor: pointer; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; font-size: 20px;
      color: var(--ion-color-primary); background: color-mix(in srgb, var(--ion-color-primary) 10%, transparent);
      transition: transform .15s, background .15s, color .15s; flex-shrink: 0; }
    .mic:active { transform: scale(0.92); }
    .mic:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    .mic.on { color: #fff; background: var(--ion-color-danger); animation: tk-mic-pulse 1.2s ease-in-out infinite; }
    @keyframes tk-mic-pulse {
      0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--ion-color-danger) 50%, transparent); }
      50% { box-shadow: 0 0 0 8px transparent; }
    }
    @media (prefers-reduced-motion: reduce) { .mic.on { animation: none; } }
  `,
})
export class DictateButtonComponent implements OnDestroy {
  readonly control = input.required<AbstractControl>();
  /** number: the value is parsed as a Polish number and replaces the field; text: appended to the field. */
  readonly mode = input<'number' | 'text'>('text');
  /** Field name for screen readers. */
  readonly label = input('pole');

  readonly supported = speechSupported();
  readonly listening = signal(false);
  private readonly toast = inject(ToastController);

  async toggle() {
    if (this.listening()) {
      stopListening();
      return;
    }
    this.listening.set(true);
    try {
      const said = await listen('pl-PL');
      this.apply(said);
    } catch (e) {
      if (e instanceof SpeechError && e.code !== 'aborted') this.notify(e.message);
    } finally {
      this.listening.set(false);
    }
  }

  private apply(alternatives: string[]) {
    const c = this.control();
    if (!alternatives.length) {
      this.notify('Nic nie usłyszałem. Spróbuj jeszcze raz.');
      return;
    }
    if (this.mode() === 'number') {
      const n = firstNumber(alternatives);
      if (n == null) {
        this.notify(`Nie rozpoznałem liczby w „${alternatives[0]}”.`);
        return;
      }
      c.setValue(n);
    } else {
      c.setValue(appendDictation(c.value, alternatives[0]));
    }
    c.markAsDirty();
  }

  private async notify(message: string) {
    const t = await this.toast.create({ message, duration: 2500, position: 'bottom' });
    await t.present();
  }

  ngOnDestroy() {
    if (this.listening()) stopListening();
  }
}
