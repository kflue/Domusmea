import { Routes } from '@angular/router';
import { permissionGuard } from '../auth/auth-guards';

export const investmentRoutes: Routes = [
  {
    path: '',
    title: 'Investments & reserves · Domusmea',
    loadComponent: () =>
      import('./investment-list/investment-list').then((m) => m.InvestmentListPage),
  },
  {
    path: 'new',
    title: 'New investment goal · Domusmea',
    canActivate: [permissionGuard('items:write')],
    loadComponent: () => import('./investment-form/investment-form').then((m) => m.InvestmentForm),
  },
  {
    path: ':id/contributions/new',
    title: 'Add reserve contribution · Domusmea',
    canActivate: [permissionGuard('items:write')],
    loadComponent: () =>
      import('./contribution-form/contribution-form').then((m) => m.ContributionForm),
  },
  {
    path: ':id/contributions/:contributionId',
    title: 'Edit reserve contribution · Domusmea',
    canActivate: [permissionGuard('items:write')],
    loadComponent: () =>
      import('./contribution-form/contribution-form').then((m) => m.ContributionForm),
  },
  {
    path: ':id',
    title: 'Edit investment goal · Domusmea',
    canActivate: [permissionGuard('items:write')],
    loadComponent: () => import('./investment-form/investment-form').then((m) => m.InvestmentForm),
  },
];
