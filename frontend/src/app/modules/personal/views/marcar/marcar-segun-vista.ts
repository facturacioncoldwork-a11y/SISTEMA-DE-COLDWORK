import { Component, inject } from '@angular/core';
import { VistaLogistica } from '../../../../core/vista/vista-logistica.service';
import { AsistenciaDias } from '../asistencia-dias/asistencia-dias';
import { Marcar } from './marcar';

/** Marcar asistencia: Logística usa la vista por días; las demás áreas, la de siempre. */
@Component({
  selector: 'app-marcar-segun-vista',
  imports: [AsistenciaDias, Marcar],
  template: `
    @if (vista.activa()) {
      <app-asistencia-dias />
    } @else {
      <app-marcar />
    }
  `,
})
export class MarcarSegunVista {
  protected readonly vista = inject(VistaLogistica);
}
