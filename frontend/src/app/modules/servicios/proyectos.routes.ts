import { Routes } from '@angular/router';
import { conArea } from '../../core/permisos/permisos.guards';

/**
 * Servicios y proyectos (coordinación comercial y operativa): cotizaciones, órdenes de los
 * clientes y cada servicio de principio a fin. Es del coordinador/ingeniero y del dueño;
 * los técnicos usan el Área técnica (/servicios) y no ven precios.
 */
export const PROYECTOS_ROUTES: Routes = [
  {
    path: 'proyectos',
    canActivate: [conArea('ventas')],
    loadComponent: () => import('./views/proyectos/proyectos').then((m) => m.Proyectos),
    children: [
      {
        path: '',
        pathMatch: 'full',
        data: { titulo: 'Panel de coordinación', sub: 'Servicios pendientes de cliente, de materiales, de facturar y de cobrar.' },
        loadComponent: () => import('./views/expedientes/expedientes').then((m) => m.Expedientes),
      },
      {
        path: 'cotizaciones',
        data: { titulo: 'Cotizaciones', sub: 'Propuestas a clientes con forma de pago y PDF.' },
        loadComponent: () => import('./views/cotizaciones/cotizaciones').then((m) => m.Cotizaciones),
      },
      {
        path: 'cotizaciones/:id',
        data: { titulo: 'Cotización', sub: 'Secciones, precios, IGV y forma de pago.' },
        loadComponent: () => import('./views/cotizacion/cotizacion').then((m) => m.CotizacionView),
      },
      {
        path: 'servicios/:id',
        data: { titulo: 'Servicio en curso', sub: 'Etapas, tareas, pagos e historial del servicio.' },
        loadComponent: () => import('./views/expediente/expediente').then((m) => m.ExpedienteView),
      },
    ],
  },
];
