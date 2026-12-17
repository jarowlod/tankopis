import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { RepoService } from './core/repo.service';

/** On app start with exactly one vehicle, open it directly; later visits to '/' show the list. */
const openSingleVehicle = () => {
  const router = inject(Router);
  const vehicles = inject(RepoService).vehicles();
  return !router.navigated && vehicles.length === 1 ? router.createUrlTree(['/vehicle', vehicles[0].id]) : true;
};

export const routes: Routes = [
  { path: '', canActivate: [openSingleVehicle], loadComponent: () => import('./pages/vehicles.page').then(m => m.VehiclesPage) },
  { path: 'data', loadComponent: () => import('./pages/data.page').then(m => m.DataPage) },
  { path: 'vehicle/new', loadComponent: () => import('./pages/vehicle-form.page').then(m => m.VehicleFormPage) },
  { path: 'vehicle/:id/edit', loadComponent: () => import('./pages/vehicle-form.page').then(m => m.VehicleFormPage) },
  { path: 'vehicle/:id', loadComponent: () => import('./pages/timeline.page').then(m => m.TimelinePage) },
  { path: 'vehicle/:id/event/new', loadComponent: () => import('./pages/event-form.page').then(m => m.EventFormPage) },
  { path: 'vehicle/:id/event/:eventId', loadComponent: () => import('./pages/event-form.page').then(m => m.EventFormPage) },
  { path: 'vehicle/:id/stats', loadComponent: () => import('./pages/stats.page').then(m => m.StatsPage) },
  { path: '**', redirectTo: '' },
];
