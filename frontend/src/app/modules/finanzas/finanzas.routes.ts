import { Routes } from '@angular/router';
import { conAlgunaArea, conArea } from '../../core/permisos/permisos.guards';

/**
 * Rutas del módulo Finanzas (dentro del shell).
 * `finanzas` es el contenedor (cabecera + pestañas) y cada pestaña es una vista hija con su área.
 */
export const FINANZAS_ROUTES: Routes = [
  {
    path: 'finanzas',
    loadComponent: () => import('./views/finanzas/finanzas').then((m) => m.Finanzas),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [conArea('finanzas')],
        data: {
          titulo: 'Panel de finanzas',
          sub: 'Saldos disponibles, cuentas por cobrar y cuentas por pagar.',
        },
        loadComponent: () => import('./views/panel/panel').then((m) => m.PanelFinanzas),
      },
      {
        path: 'terceros',
        data: {
          titulo: 'Clientes y proveedores',
          sub: 'Registro de clientes y proveedores: RUC, crédito y contacto.',
        },
        loadComponent: () => import('./views/terceros/terceros').then((m) => m.Terceros),
      },
      {
        path: 'ventas',
        canActivate: [conArea('ventas')],
        data: {
          titulo: 'Ventas',
          sub: 'Facturas, boletas y notas emitidas. Cada una genera su asiento y su cuenta por cobrar.',
          operacion: 'venta',
        },
        loadComponent: () =>
          import('./views/comprobantes/comprobantes').then((m) => m.Comprobantes),
      },
      {
        path: 'facturacion',
        canActivate: [conAlgunaArea('ventas', 'contabilidad', 'finanzas')],
        data: {
          titulo: 'Facturación electrónica',
          sub: 'Facturas, boletas y notas enviadas directo a SUNAT. Al ser aceptadas se registran en Ventas.',
        },
        loadComponent: () => import('./views/facturacion/facturacion').then((m) => m.Facturacion),
      },
      {
        path: 'compras',
        canActivate: [conArea('contabilidad')],
        data: {
          titulo: 'Compras',
          sub: 'Comprobantes de tus proveedores. IGV como crédito fiscal, asiento y cuenta por pagar.',
          operacion: 'compra',
        },
        loadComponent: () =>
          import('./views/comprobantes/comprobantes').then((m) => m.Comprobantes),
      },
      {
        path: 'caja-bancos',
        canActivate: [conAlgunaArea('finanzas', 'caja')],
        data: {
          titulo: 'Caja y bancos',
          sub: 'Cuentas, saldos y cada cobro, pago o transferencia.',
        },
        loadComponent: () => import('./views/caja-bancos/caja-bancos').then((m) => m.CajaBancos),
      },
      {
        path: 'transferencias',
        canActivate: [conArea('finanzas')],
        data: {
          titulo: 'Transferencias',
          sub: 'Solicitud, autorización por firmas y ejecución de transferencias bancarias.',
        },
        loadComponent: () =>
          import('./views/transferencias/transferencias').then((m) => m.Transferencias),
      },
      {
        path: 'cuentas-cobrar',
        canActivate: [conArea('finanzas')],
        data: {
          titulo: 'Cuentas por cobrar',
          sub: 'Lo que te deben tus clientes, por antigüedad.',
          operacion: 'venta',
        },
        loadComponent: () => import('./views/pendientes/pendientes').then((m) => m.Pendientes),
      },
      {
        path: 'cuentas-pagar',
        canActivate: [conArea('finanzas')],
        data: {
          titulo: 'Cuentas por pagar',
          sub: 'Lo que debes a tus proveedores, por vencimiento.',
          operacion: 'compra',
        },
        loadComponent: () => import('./views/pendientes/pendientes').then((m) => m.Pendientes),
      },
    ],
  },
  // Rutas del menú antiguo → al módulo nuevo
  { path: 'terceros', redirectTo: 'finanzas/terceros' },
  { path: 'compras', redirectTo: 'finanzas/compras' },
  { path: 'caja-bancos', redirectTo: 'finanzas/caja-bancos' },
  { path: 'cuentas-cobrar', redirectTo: 'finanzas/cuentas-cobrar' },
  { path: 'cuentas-pagar', redirectTo: 'finanzas/cuentas-pagar' },
];
