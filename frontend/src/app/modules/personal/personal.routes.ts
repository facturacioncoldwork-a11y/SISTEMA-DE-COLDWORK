import { Routes } from '@angular/router';
import { conArea } from '../../core/permisos/permisos.guards';

/**
 * Personal: asistencia (marcas, registro mensual) y horario de la empresa.
 * "Marcar" es para todo miembro (cada uno marca lo suyo); el resto solo para quien gestiona Personal.
 * La base de datos aplica las mismas reglas (RLS), así que esto solo ordena la pantalla.
 */
export const PERSONAL_ROUTES: Routes = [
  {
    path: 'personal',
    loadComponent: () => import('./views/personal/personal').then((m) => m.Personal),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [conArea('personal')],
        data: { titulo: 'Asistencia de hoy', sub: 'Presentes, personal en campo y ausencias del día.' },
        loadComponent: () => import('./views/hoy/hoy').then((m) => m.AsistenciaHoy),
      },
      {
        path: 'marcar',
        data: { titulo: 'Marcar asistencia', sub: 'Registro de entrada y salida.' },
        loadComponent: () => import('./views/marcar/marcar-segun-vista').then((m) => m.MarcarSegunVista),
      },
      {
        path: 'registro',
        canActivate: [conArea('personal')],
        data: { titulo: 'Registro de asistencia', sub: 'Horas trabajadas, tardanzas y horas extra del mes.' },
        loadComponent: () => import('./views/registro/registro').then((m) => m.Registro),
      },
      {
        path: 'informe',
        canActivate: [conArea('personal')],
        data: { titulo: 'Informe general', sub: 'Asistencias, faltas, tardanzas y los más puntuales, por mes o por año.' },
        loadComponent: () => import('./views/informe/informe').then((m) => m.InformeAsistencia),
      },
      {
        path: 'horario',
        canActivate: [conArea('personal')],
        data: { titulo: 'Horario y formas de marcar', sub: 'Jornada, refrigerio, tolerancia y formas de marcar.' },
        loadComponent: () => import('./views/horario/horario').then((m) => m.HorarioView),
      },
    ],
  },
];
