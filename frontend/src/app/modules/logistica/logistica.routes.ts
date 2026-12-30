import { Routes } from '@angular/router';
import { conAlgunaArea, conArea, soloDueno } from '../../core/permisos/permisos.guards';

/**
 * Rutas del módulo Almacén y logística (dentro del shell). Área: logística.
 * `logistica` es el contenedor (cabecera + navegación) y cada pestaña es una vista hija.
 */
export const LOGISTICA_ROUTES: Routes = [
  {
    path: 'logistica',
    canActivate: [conArea('logistica')],
    loadComponent: () => import('./views/logistica/logistica').then((m) => m.Logistica),
    children: [
      {
        path: '',
        pathMatch: 'full',
        data: {
          titulo: 'Panel de almacén',
          sub: 'Valor del inventario, alertas de reposición y movimientos.',
        },
        loadComponent: () => import('./views/panel/panel').then((m) => m.Panel),
      },
      {
        path: 'inventario',
        data: {
          titulo: 'Inventario',
          sub: 'Stock por producto y almacén, con su kardex.',
        },
        loadComponent: () => import('./views/inventario/inventario').then((m) => m.Inventario),
      },
      {
        path: 'llegadas',
        data: {
          titulo: 'Llegada de producto',
          sub: 'Registra lo que entra al almacén, con o sin orden de compra.',
        },
        loadComponent: () => import('./views/llegadas/llegadas').then((m) => m.Llegadas),
      },
      {
        path: 'salidas',
        data: {
          titulo: 'Salida de producto',
          sub: 'Despachos a servicios técnicos, ventas, consumo, mermas y transferencias.',
        },
        loadComponent: () => import('./views/salidas/salidas').then((m) => m.Salidas),
      },
      {
        path: 'guias',
        data: {
          titulo: 'Guías de remisión',
          sub: 'Guías de remisión electrónicas emitidas a SUNAT.',
        },
        loadComponent: () => import('./views/guias/guias').then((m) => m.Guias),
      },
      {
        path: 'ordenes-compra',
        data: {
          titulo: 'Órdenes de compra',
          sub: 'Desde el borrador hasta que el último producto llega al almacén.',
        },
        loadComponent: () =>
          import('./views/ordenes-compra/ordenes-compra').then((m) => m.OrdenesCompra),
      },
      {
        path: 'proveedores',
        data: {
          titulo: 'Proveedores',
          sub: 'A quién le compras, condiciones de crédito y calificación.',
        },
        loadComponent: () => import('./views/proveedores/proveedores').then((m) => m.Proveedores),
      },
      {
        path: 'precios',
        data: {
          titulo: 'Precios de proveedores',
          sub: 'Historial de precios por producto y proveedor.',
        },
        loadComponent: () => import('./views/precios/precios').then((m) => m.Precios),
      },
      {
        path: 'almacenes',
        data: {
          titulo: 'Almacenes',
          sub: 'Almacén principal, unidades móviles de técnicos y obras.',
        },
        loadComponent: () => import('./views/almacenes/almacenes').then((m) => m.Almacenes),
      },
      {
        path: 'pagos',
        canActivate: [soloDueno],
        data: {
          titulo: 'Pagos a proveedores',
          sub: 'Lo comprado por proyecto, cuándo llega y cuánto debemos: adelantos, saldos y créditos.',
        },
        loadComponent: () => import('./views/pagos/pagos').then((m) => m.PagosProveedores),
      },
      {
        path: 'asistencia',
        canActivate: [soloDueno],
        data: {
          titulo: 'Asistencia del equipo',
          sub: 'Asistencia, tardanzas y faltas del personal de almacén.',
        },
        loadComponent: () =>
          import('./views/asistencia/asistencia').then((m) => m.AsistenciaLogistica),
      },
    ],
  },
  // Consulta de guías para todo el equipo (quien es de Logística las trabaja en /logistica/guias)
  {
    path: 'guias',
    loadComponent: () => import('./views/guias/guias-consulta').then((m) => m.GuiasConsulta),
  },
  // Consulta de órdenes de compra (permiso puntual "Órdenes"; Logística las trabaja en /logistica/ordenes-compra)
  {
    path: 'ordenes-compra',
    canActivate: [conAlgunaArea('logistica', 'ordenes')],
    loadComponent: () =>
      import('./views/ordenes-compra/ordenes-compra-consulta').then((m) => m.OrdenesCompraConsulta),
  },
  // Rutas antiguas del menú → al módulo nuevo
  { path: 'inventario', redirectTo: 'logistica/inventario' },
];
