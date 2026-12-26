import { MEDICIONES } from '../data/catalogos';
import type { Informe, Medicion, OrdenTrabajo } from '../models/servicios.model';

export interface RevisionIa {
  orden: OrdenTrabajo;
  cambios: Partial<Informe>;
  anexoId?: string;
}

export function proponerMediciones(actuales: Medicion[], lectura: Medicion[]): Medicion[] {
  return actuales.map((actual) => {
    const nueva = lectura.find((m) => m.clave === actual.clave);
    return nueva && Number.isFinite(nueva.valor) ? { ...actual, valor: nueva.valor } : actual;
  });
}

// Solo se permite aprobar sobre la misma orden y los valores que se revisaron.
export function vigente(revision: RevisionIa, actual: OrdenTrabajo | undefined): boolean {
  if (!actual || actual.id !== revision.orden.id || actual.estado === 'cerrada') return false;
  if (revision.anexoId && !actual.informe.anexos?.some((a) => a.id === revision.anexoId)) return false;
  const campos = Object.keys(revision.cambios) as (keyof Informe)[];
  return campos.every((campo) => JSON.stringify(actual.informe[campo]) === JSON.stringify(revision.orden.informe[campo]));
}

export function compararInforme({ orden, cambios }: RevisionIa) {
  const anterior = orden.informe;
  const filas: { campo: string; antes: string; despues: string }[] = [];
  function agregar(campo: string, antes: string, despues: string) {
    if (antes !== despues) filas.push({ campo, antes: antes || 'Sin datos', despues: despues || 'Vacío' });
  }
  for (const m of cambios.mediciones ?? []) {
    const dato = MEDICIONES.find((d) => d.clave === m.clave);
    const previo = anterior.mediciones.find((a) => a.clave === m.clave);
    const formato = (v: number | null | undefined) => v == null ? '' : `${v} ${dato?.unidad ?? ''}`.trim();
    agregar(dato?.nombre ?? m.clave, formato(previo?.valor), formato(m.valor));
  }
  if (cambios.areas) {
    const areas = (i: Partial<Informe>) => (i.areas ?? []).map((a) => [a.nombre, a.detalle].join('\n')).join('\n\n');
    agregar('Áreas', areas(anterior), areas(cambios));
  }
  if (cambios.cuadros) {
    const cuadros = (i: Partial<Informe>) => (i.cuadros ?? []).map((c) =>
      [c.titulo, ...[c.columnas, ...c.filas].map((fila) => fila.join(' | '))].join('\n')
    ).join('\n\n');
    agregar('Cuadros técnicos', cuadros(anterior), cuadros(cambios));
  }
  if (cambios.diagnostico !== undefined) agregar('Diagnóstico', anterior.diagnostico, cambios.diagnostico);
  if (cambios.trabajos !== undefined) agregar('Trabajos', anterior.trabajos, cambios.trabajos);
  if (cambios.recomendaciones !== undefined) agregar('Recomendaciones', anterior.recomendaciones, cambios.recomendaciones);
  return filas;
}
