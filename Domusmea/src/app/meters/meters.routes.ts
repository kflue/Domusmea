import { Routes } from '@angular/router';
import { permissionGuard } from '../auth/auth-guards';

export const meterRoutes: Routes = [
  {
    path: '',
    title: 'Meter insights · Domusmea',
    loadComponent: () => import('./meter-list/meter-list').then((m) => m.MeterListPage),
  },
  {
    path: 'new',
    title: 'New meter reading · Domusmea',
    canActivate: [permissionGuard('finance:write')],
    loadComponent: () => import('./meter-form/meter-form').then((m) => m.MeterForm),
  },
  {
    path: ':id',
    title: 'Edit meter reading · Domusmea',
    canActivate: [permissionGuard('finance:write')],
    loadComponent: () => import('./meter-form/meter-form').then((m) => m.MeterForm),
  },
];
