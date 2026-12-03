import { ATS, MEDICIONES } from '../data/catalogos';
import type { EstadoOrden, Informe, OrdenTrabajo } from '../models/ordenes.model';

/** Fecha local del celular "AAAA-MM-DD". */
export function hoy(d = new Date()): string {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** Fecha y hora local "AAAA-MM-DDTHH:MM" (no UTC: el informe muestra la hora de Lima). */
export function ahoraLocal(d = new Date()): string {
  return `${hoy(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

const dos = (n: number) => String(n).padStart(2, '0');

export function informeVacio(): Informe {
  return {
    ats: {},
    mediciones: MEDICIONES.map((m) => ({ clave: m.clave, valor: null })),
    diagnostico: '',
    trabajos: '',
    repuestos: [],
    gasCargadoKg: null,
    gasRecuperadoKg: null,
    fotos: [],
    recomendaciones: '',
    equipoOperativo: null,
  };
}

/** La API puede traer un informe a medias (órdenes nuevas): se completa con lo vacío. */
export function normalizar(o: OrdenTrabajo): OrdenTrabajo {
  const base = informeVacio();
  const inf = { ...base, ...(o.informe ?? {}) };
  // Mediciones: siempre las del catálogo, con el valor guardado si existe
  inf.mediciones = MEDICIONES.map((m) => ({ clave: m.clave, valor: inf.mediciones?.find((x) => x.clave === m.clave)?.valor ?? null }));
  return { ...o, tecnicos: o.tecnicos ?? [], informe: inf };
}

export function esMia(o: Pick<OrdenTrabajo, 'tecnicos'>, usuarioId: string | null | undefined): boolean {
  return !!usuarioId && o.tecnicos.includes(usuarioId);
}

const ORDEN_ESTADO: Record<EstadoOrden, number> = { en_curso: 0, por_firmar: 1, programada: 2, cerrada: 3 };

/** Primero lo que está en curso o por firmar; luego por fecha y hora. */
export function ordenar(lista: OrdenTrabajo[]): OrdenTrabajo[] {
  return [...lista].sort(
    (a, b) => ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] || `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`),
  );
}

/** "Hoy", "Mañana", "Atrasada" o la fecha corta. */
export function etiquetaFecha(o: Pick<OrdenTrabajo, 'fecha' | 'estado'>, dia = hoy()): string {
  if (o.estado !== 'cerrada' && o.fecha < dia) return 'Atrasada';
  if (o.fecha === dia) return 'Hoy';
  const manana = new Date(`${dia}T12:00:00`);
  manana.setDate(manana.getDate() + 1);
  if (o.fecha === hoy(manana)) return 'Mañana';
  const [a, m, d] = o.fecha.split('-');
  return `${d}/${m}/${a}`;
}

export function atsCompleto(i: Informe): boolean {
  return ATS.every((a) => i.ats[a.clave]);
}

/** Avance del informe (0-100): qué secciones ya tienen datos. */
export function avance(i: Informe): number {
  const partes = [
    atsCompleto(i),
    i.mediciones.some((m) => m.valor !== null),
    !!i.diagnostico.trim(),
    !!i.trabajos.trim(),
    i.fotos.length > 0,
    i.equipoOperativo !== null,
    !!i.firmaCliente && !!i.firmaNombre?.trim(),
  ];
  return Math.round((partes.filter(Boolean).length / partes.length) * 100);
}

/** Qué falta para pasar al siguiente estado (null = se puede). Mismas reglas que la web y la base. */
export function faltaPara(paso: 'empezar' | 'terminar' | 'cerrar', i: Informe): string | null {
  if (paso === 'empezar') return atsCompleto(i) ? null : 'Marca todo el Análisis de Trabajo Seguro (ATS) antes de empezar.';
  if (paso === 'terminar') {
    if (!i.trabajos.trim()) return 'Describe el trabajo realizado.';
    if (i.equipoOperativo === null) return 'Indica si el equipo queda operativo.';
    return null;
  }
  if (!i.firmaCliente) return 'Falta la firma del cliente.';
  if (!i.firmaNombre?.trim()) return 'Escribe el nombre de quien firma.';
  return null;
}
