import { Routes } from '@angular/router';

export const documentRoutes: Routes = [
  {
    path: '',
    title: 'Digital house file · Domusmea',
    loadComponent: () => import('./document-list/document-list').then((m) => m.DocumentListPage),
  },
];
