import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/vehicles.page').then(m => m.VehiclesPage) },
  { path: 'data', loadComponent: () => import('./pages/data.page').then(m => m.DataPage) },
  { path: 'vehicle/:id', loadComponent: () => import('./pages/timeline.page').then(m => m.TimelinePage) },
  { path: 'vehicle/:id/event/new', loadComponent: () => import('./pages/event-form.page').then(m => m.EventFormPage) },
  { path: 'vehicle/:id/stats', loadComponent: () => import('./pages/stats.page').then(m => m.StatsPage) },
  { path: '**', redirectTo: '' },
];
