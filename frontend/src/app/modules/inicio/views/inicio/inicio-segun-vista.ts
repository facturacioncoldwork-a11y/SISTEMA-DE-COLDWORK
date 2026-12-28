import { Component, inject } from '@angular/core';
import { VistaLogistica } from '../../../../core/vista/vista-logistica.service';
import { Tablero } from '../../../logistica/views/tablero/tablero';
import { Inicio } from './inicio';

/** Inicio: Logística abre en su dashboard; las demás áreas, en el inicio de siempre. */
@Component({
  selector: 'app-inicio-segun-vista',
  imports: [Inicio, Tablero],
  template: `
    @if (vista.activa()) {
      <app-tablero-logistica />
    } @else {
      <app-inicio />
    }
  `,
})
export class InicioSegunVista {
  protected readonly vista = inject(VistaLogistica);
}
