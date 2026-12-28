import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { EmpresaActualService } from '../empresa/services/empresa-actual.service';
import type { MiEmpresa } from '../../modules/empresas/models/empresa.model';

const CLAVE_TEMA = 'coldwork-tema-logistica';

/** ¿Esta persona trabaja solo en Logística? Es quien usa la vista nueva; los demás siguen igual. */
export function esVistaLogistica(e: Pick<MiEmpresa, 'rol' | 'areas'> | null | undefined): boolean {
  return e?.rol === 'trabajador' && e.areas.length === 1 && e.areas[0] === 'logistica';
}

/**
 * Vista nueva de Logística: menú, colores, dashboard, asistencia y avisos.
 * Pone las clases del tema en <html> para que también las tomen los diálogos, que se
 * dibujan fuera de la pantalla, y las quita al cambiar de empresa o cerrar sesión.
 */
@Injectable({ providedIn: 'root' })
export class VistaLogistica {
  private readonly empresa = inject(EmpresaActualService);

  readonly activa = computed(() => esVistaLogistica(this.empresa.actual()));
  /** Abre en oscuro; se recuerda en este dispositivo. */
  readonly oscuro = signal(localStorage.getItem(CLAVE_TEMA) !== 'claro');

  constructor() {
    effect(() => {
      const raiz = document.documentElement.classList;
      raiz.toggle('vista-log', this.activa());
      raiz.toggle('dark', this.activa() && this.oscuro());
    });
  }

  fijarTema(oscuro: boolean) {
    this.oscuro.set(oscuro);
    localStorage.setItem(CLAVE_TEMA, oscuro ? 'oscuro' : 'claro');
  }
}
