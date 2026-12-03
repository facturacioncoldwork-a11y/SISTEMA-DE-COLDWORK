import type { Routes } from '@angular/router';
import { conEmpresa, conSesion, sinSesion } from './core/auth/auth.guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'app/ordenes' },
  { path: 'login', canActivate: [sinSesion], loadComponent: () => import('./modules/auth/views/login/login.page').then((m) => m.LoginPage) },
  {
    path: 'empresa',
    canActivate: [conSesion],
    loadComponent: () => import('./modules/auth/views/elegir-empresa/elegir-empresa.page').then((m) => m.ElegirEmpresaPage),
  },
  {
    path: 'sin-empresa',
    canActivate: [conSesion],
    loadComponent: () => import('./modules/auth/views/sin-empresa/sin-empresa.page').then((m) => m.SinEmpresaPage),
  },
  {
    path: 'app',
    canActivate: [conSesion, conEmpresa],
    loadComponent: () => import('./layout/tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'ordenes' },
      { path: 'ordenes', loadChildren: () => import('./modules/ordenes/ordenes.routes').then((m) => m.ORDENES_RUTAS) },
      { path: 'asistencia', loadComponent: () => import('./modules/asistencia/views/marcar/marcar.page').then((m) => m.MarcarPage) },
      { path: 'perfil', loadComponent: () => import('./modules/perfil/views/perfil/perfil.page').then((m) => m.PerfilPage) },
    ],
  },
  { path: '**', redirectTo: 'app/ordenes' },
];
