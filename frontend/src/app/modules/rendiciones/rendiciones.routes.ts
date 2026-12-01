import { Routes } from '@angular/router';

/**
 * Viáticos y rendición de cuentas. Todo miembro entra (cada uno rinde lo suyo); la base de datos
 * decide qué ve cada uno: el trabajador sus rendiciones, Finanzas y Contabilidad todas.
 */
export const RENDICIONES_ROUTES: Routes = [
  { path: 'rendiciones', data: { vista: 'mias' }, loadComponent: () => import('./views/rendiciones/rendiciones').then((m) => m.Rendiciones) },
  { path: 'rendiciones/revision', data: { vista: 'revisar' }, loadComponent: () => import('./views/rendiciones/rendiciones').then((m) => m.Rendiciones) },
  { path: 'rendiciones/todas', data: { vista: 'todas' }, loadComponent: () => import('./views/rendiciones/rendiciones').then((m) => m.Rendiciones) },
  { path: 'rendiciones/:id', loadComponent: () => import('./views/rendicion/rendicion').then((m) => m.Rendicion) },
];
