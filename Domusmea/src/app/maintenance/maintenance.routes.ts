import { Routes } from '@angular/router';
import { permissionGuard } from '../auth/auth-guards';

export const maintenanceRoutes: Routes = [
  {
    path: '',
    title: 'Maintenance planner · Domusmea',
    loadComponent: () =>
      import('./maintenance-list/maintenance-list').then((m) => m.MaintenanceListPage),
  },
  {
    path: 'new',
    title: 'New maintenance task · Domusmea',
    canActivate: [permissionGuard('maintenance:write')],
    loadComponent: () =>
      import('./maintenance-form/maintenance-form').then((m) => m.MaintenanceForm),
  },
  {
    path: ':id',
    title: 'Edit maintenance task · Domusmea',
    canActivate: [permissionGuard('maintenance:write')],
    loadComponent: () =>
      import('./maintenance-form/maintenance-form').then((m) => m.MaintenanceForm),
  },
];
