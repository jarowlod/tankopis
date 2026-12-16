import { AlertController } from '@ionic/angular/standalone';
import { RepoService } from '../core/repo.service';
import { Vehicle } from '../core/models';

/** Add (no vehicle) or edit dialog for a vehicle. */
export async function openVehicleDialog(alerts: AlertController, repo: RepoService, v?: Vehicle): Promise<void> {
  const alert = await alerts.create({
    header: v ? 'Edytuj pojazd' : 'Nowy pojazd',
    inputs: [
      { name: 'name', placeholder: 'Nazwa (np. Octavia)', value: v?.name },
      { name: 'make', placeholder: 'Marka (np. Skoda, VW, Toyota)', value: v?.make },
      { name: 'model', placeholder: 'Model', value: v?.model },
      { name: 'plate', placeholder: 'Nr rejestracyjny', value: v?.plate },
    ],
    buttons: [
      { text: 'Anuluj', role: 'cancel' },
      {
        text: v ? 'Zapisz' : 'Dodaj',
        handler: (d: Record<string, string>) => {
          if (!d['name']?.trim()) return false;
          const opt = (k: string) => d[k]?.trim() || null;
          const data = { name: d['name'].trim(), make: opt('make'), model: opt('model'), plate: opt('plate'), fuelType: v?.fuelType ?? null };
          v ? repo.updateVehicle({ ...v, ...data }) : repo.addVehicle(data);
          return true;
        },
      },
    ],
  });
  await alert.present();
}
