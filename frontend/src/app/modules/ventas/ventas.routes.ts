import { Routes } from '@angular/router';
import { conAlgunaArea, conArea } from '../../core/permisos/permisos.guards';

/**
 * Módulo Ventas (dentro del shell). Entra el vendedor (área "comercial") y el coordinador
 * (área "ventas"). Cotizaciones, ventas registradas y facturación reutilizan las pantallas
 * de Servicios y proyectos y de Finanzas: una sola versión de cada una.
 */
export const VENTAS_ROUTES: Routes = [
  {
    path: 'ventas',
    canActivate: [conAlgunaArea('comercial', 'ventas')],
    loadComponent: () => import('./views/ventas/ventas').then((m) => m.Ventas),
    children: [
      {
        path: '',
        pathMatch: 'full',
        data: {
          titulo: 'Panel de ventas',
          sub: 'Tus cotizaciones abiertas, lo vendido este mes y a quién dar seguimiento.',
        },
        loadComponent: () => import('./views/panel/panel').then((m) => m.PanelVentas),
      },
      {
        path: 'cotizaciones',
        data: {
          titulo: 'Cotizaciones',
          sub: 'Productos, servicios y proyectos. Ves las de todo el equipo y editas las tuyas.',
        },
        loadComponent: () =>
          import('../servicios/views/cotizaciones/cotizaciones').then((m) => m.Cotizaciones),
      },
      {
        path: 'cotizaciones/:id',
        data: { titulo: 'Cotización', sub: 'Productos o partidas, precios, IGV y forma de pago.' },
        loadComponent: () =>
          import('../servicios/views/cotizacion/cotizacion').then((m) => m.CotizacionView),
      },
      {
        path: 'catalogo',
        data: {
          titulo: 'Catálogo y stock',
          sub: 'Productos, stock disponible y precio de venta. Marca cantidades para cotizar.',
        },
        loadComponent: () => import('./views/catalogo/catalogo').then((m) => m.CatalogoVentas),
      },
      {
        path: 'clientes',
        data: {
          titulo: 'Clientes',
          sub: 'Registro de clientes: RUC o DNI, contacto y días de crédito.',
          soloClientes: true,
        },
        loadComponent: () => import('../finanzas/views/terceros/terceros').then((m) => m.Terceros),
      },
      {
        path: 'registro-cotizaciones',
        canActivate: [conArea('ventas')],
        data: {
          titulo: 'Registro de cotizaciones',
          sub: 'Cuántas cotizó cada vendedor, cuántas se aprobaron, cuántas al aire y cuántas rechazadas.',
        },
        loadComponent: () =>
          import('./views/registro/registro').then((m) => m.RegistroCotizaciones),
      },
      {
        path: 'mejores-clientes',
        canActivate: [conArea('ventas')],
        data: {
          titulo: 'Mejores clientes',
          sub: 'Quiénes compran más, cuánto pesan en la venta y cómo pagan.',
        },
        loadComponent: () =>
          import('./views/mejores-clientes/mejores-clientes').then((m) => m.MejoresClientes),
      },
      {
        path: 'registro',
        canActivate: [conArea('ventas')],
        data: {
          titulo: 'Ventas registradas',
          sub: 'Facturas, boletas y notas emitidas. Cada una genera su asiento y su cuenta por cobrar.',
          operacion: 'venta',
        },
        loadComponent: () =>
          import('../finanzas/views/comprobantes/comprobantes').then((m) => m.Comprobantes),
      },
      {
        path: 'facturacion',
        canActivate: [conAlgunaArea('ventas', 'contabilidad', 'finanzas')],
        data: {
          titulo: 'Facturación electrónica',
          sub: 'Facturas, boletas y notas enviadas directo a SUNAT. Al ser aceptadas se registran en Ventas.',
        },
        loadComponent: () =>
          import('../finanzas/views/facturacion/facturacion').then((m) => m.Facturacion),
      },
    ],
  },
];
