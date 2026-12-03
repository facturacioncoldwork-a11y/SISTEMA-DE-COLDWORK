import type { Routes } from '@angular/router';

export const ORDENES_RUTAS: Routes = [
  { path: '', loadComponent: () => import('./views/lista/lista.page').then((m) => m.ListaOrdenesPage) },
  { path: ':id', loadComponent: () => import('./views/detalle/detalle.page').then((m) => m.DetalleOrdenPage) },
];
