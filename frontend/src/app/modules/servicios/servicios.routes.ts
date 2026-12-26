import { Routes } from '@angular/router';
import { conAlgunaArea } from '../../core/permisos/permisos.guards';

/**
 * Servicios técnicos: órdenes de trabajo, informes de campo y equipos de clientes.
 * Área técnica y el coordinador de Servicios y proyectos (área Ventas), que revisa los informes.
 */
export const SERVICIOS_ROUTES: Routes = [
  {
    path: 'servicios',
    canActivate: [conAlgunaArea('tecnica', 'ventas')],
    loadComponent: () => import('./views/servicios/servicios').then((m) => m.Servicios),
    children: [
      {
        path: '',
        pathMatch: 'full',
        data: { titulo: 'Tablero de servicios', sub: 'Órdenes de trabajo del día, quién las atiende y en qué van.' },
        loadComponent: () => import('./views/tablero/tablero').then((m) => m.Tablero),
      },
      {
        path: 'informes',
        data: { titulo: 'Informes técnicos', sub: 'Todos los informes de servicio: búscalos y descárgalos en PDF o Word.' },
        loadComponent: () => import('./views/informes/informes').then((m) => m.Informes),
      },
      {
        path: 'ordenes/:id',
        data: { titulo: 'Informe técnico', sub: 'Diagnóstico, trabajos realizados, fotos y conformidad del cliente.' },
        loadComponent: () => import('./views/informe/informe').then((m) => m.InformeTecnico),
      },
      {
        path: 'equipos',
        data: { titulo: 'Equipos de clientes', sub: 'Hoja de vida de cada equipo: todos sus servicios e informes.' },
        loadComponent: () => import('./views/equipos/equipos').then((m) => m.Equipos),
      },
    ],
  },
];
