import type { Ausencia, Comision, Horario, Justificacion, Marca } from '../models/personal.model';
import { esLaborable } from './feriados';
import { aMinutos, resumenDia } from './horas';

/**
 * Informe general de asistencia (mes o año) y orden de puntualidad.
 *
 * Reglas, para que sea justo:
 *  - Se cuenta desde la primera marca de cada persona: antes no trabajaba o no se usaba el sistema.
 *  - Domingos, feriados y (si la empresa no trabaja) sábados no son falta.
 *  - Descanso médico, vacaciones, permisos y licencias NO bajan la puntualidad.
 *  - Comisión / trabajo fuera de oficina (planta, obra, viaje) cuenta como día trabajado, no como falta.
 *  - Una marca por aprobar no suma ni resta hasta que el supervisor la apruebe.
 */
export type EstadoInforme = 'puntual' | 'tarde' | 'falta' | 'justificado' | 'comision' | 'pendiente' | 'libre' | 'nada';

export interface PersonaInforme {
  id: string;
  nombre: string;
  cargo: string;
  activo: boolean;
}

export interface DiaInforme {
  fecha: string;
  estado: EstadoInforme;
  entrada?: string;
  salida?: string;
  tardanza: number;
  trabajados: number;
  justificacion?: Justificacion;
}

export interface ResumenPersona {
  puntuales: number;
  tardanzas: number;
  minutosTarde: number;
  faltas: number;
  justificados: number;
  /** Días de comisión / trabajo fuera de oficina (cuentan como trabajados, no como falta). */
  comisiones: number;
  pendientes: number;
  /** Días que sí debía trabajar y ya se pueden evaluar. */
  evaluados: number;
  trabajados: number;
  /** % de días evaluados en que vino (0 a 100), o null si aún no hay días. */
  asistencia: number | null;
  /** % de días evaluados en que llegó a tiempo (una falta cuenta como no puntual). */
  puntualidad: number | null;
}

export interface Contexto {
  horario: Horario;
  hoy: string;
  ahoraMin: number;
  sabado: boolean;
}

/** Con menos días que estos, el porcentaje todavía no dice mucho: no entra al orden de puntualidad. */
export const MINIMO_DIAS = 5;

export function fechasEntre(desde: string, hasta: string): string[] {
  const lista: string[] = [];
  const d = new Date(`${desde}T12:00:00`);
  for (;;) {
    const f = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (f > hasta) return lista;
    lista.push(f);
    d.setDate(d.getDate() + 1);
  }
}

/**
 * Estado de cada día de cada persona entre `desde` y `hasta`. Las marcas pueden traer días
 * anteriores a `desde`: sirven para saber que la persona ya trabajaba.
 */
export function diasPorPersona(
  personas: readonly PersonaInforme[],
  marcas: readonly Marca[],
  ausencias: readonly Ausencia[],
  comisiones: readonly Comision[],
  desde: string,
  hasta: string,
  ctx: Contexto,
): Map<string, DiaInforme[]> {
  const marcaDe = new Map(marcas.map((m) => [`${m.trabajadorId}|${m.fecha}`, m]));
  const ausenciaDe = new Map(ausencias.map((a) => [`${a.trabajadorId}|${a.fecha}`, a]));
  const comisionDe = new Map(comisiones.map((c) => [`${c.trabajadorId}|${c.fecha}`, c]));
  const primera = new Map<string, string>();
  const ultima = new Map<string, string>();
  for (const m of marcas) {
    const p = primera.get(m.trabajadorId);
    const u = ultima.get(m.trabajadorId);
    if (!p || m.fecha < p) primera.set(m.trabajadorId, m.fecha);
    if (!u || m.fecha > u) ultima.set(m.trabajadorId, m.fecha);
  }
  const fechas = fechasEntre(desde, hasta);
  const limite = aMinutos(ctx.horario.entrada) + ctx.horario.tolerancia;

  return new Map(
    personas.map((p) => {
      const inicio = primera.get(p.id) ?? '9999-12-31';
      // Quien ya no trabaja aquí: se cuenta hasta su última marca
      const fin = p.activo ? ctx.hoy : (ultima.get(p.id) ?? '0000-01-01');
      const dias = fechas.map((fecha): DiaInforme => {
        const base = { fecha, tardanza: 0, trabajados: 0 };
        const m = marcaDe.get(`${p.id}|${fecha}`);
        const a = ausenciaDe.get(`${p.id}|${fecha}`);
        const c = comisionDe.get(`${p.id}|${fecha}`);
        const laborable = esLaborable(fecha, ctx.sabado);
        if (m?.entrada) {
          const r = resumenDia(m, ctx.horario);
          const hecho = { ...base, entrada: m.entrada, salida: m.salida, trabajados: r.trabajados };
          if (m.pendiente) return { ...hecho, estado: 'pendiente' };
          // Trabajó en domingo o feriado: suma horas, pero no hay hora de entrada que cumplir
          if (!laborable) return { ...hecho, estado: 'libre' };
          return { ...hecho, estado: r.tardanza ? 'tarde' : 'puntual', tardanza: r.tardanza };
        }
        if (fecha > ctx.hoy || fecha < inicio || fecha > fin) return { ...base, estado: 'nada' };
        if (!laborable) return { ...base, estado: 'libre' };
        if (a) return { ...base, estado: 'justificado', justificacion: a.tipo };
        // Comisión / trabajo fuera de oficina: día trabajado, no es falta
        if (c) return { ...base, estado: 'comision' };
        // Hoy todavía puede llegar
        if (fecha === ctx.hoy && ctx.ahoraMin <= limite) return { ...base, estado: 'nada' };
        return { ...base, estado: 'falta' };
      });
      return [p.id, dias];
    }),
  );
}

export function resumir(dias: readonly DiaInforme[]): ResumenPersona {
  const n = (e: EstadoInforme) => dias.filter((d) => d.estado === e).length;
  const puntuales = n('puntual');
  const tardanzas = n('tarde');
  const faltas = n('falta');
  const evaluados = puntuales + tardanzas + faltas;
  return {
    puntuales,
    tardanzas,
    minutosTarde: dias.reduce((s, d) => s + d.tardanza, 0),
    faltas,
    justificados: n('justificado'),
    comisiones: n('comision'),
    pendientes: n('pendiente'),
    evaluados,
    trabajados: dias.reduce((s, d) => s + d.trabajados, 0),
    asistencia: evaluados ? ((puntuales + tardanzas) / evaluados) * 100 : null,
    puntualidad: evaluados ? (puntuales / evaluados) * 100 : null,
  };
}

/** Redondea sin mentir: 99.6 % no se muestra como 100 %. */
export function porciento(v: number | null): string {
  if (v === null) return '—';
  return `${v > 99 && v < 100 ? 99 : Math.round(v)} %`;
}

export type Nivel = 'excelente' | 'bueno' | 'regular' | 'mejorar' | 'pocos';

export const NIVELES: Record<Nivel, { nombre: string; clase: string }> = {
  excelente: { nombre: 'Excelente', clase: 'ok' },
  bueno: { nombre: 'Bueno', clase: 'ok' },
  regular: { nombre: 'Regular', clase: 'bajo' },
  mejorar: { nombre: 'Por mejorar', clase: 'agotado' },
  pocos: { nombre: 'Pocos días', clase: 'sin-punto' },
};

export function nivelDe(r: ResumenPersona): Nivel {
  if (r.puntualidad === null || r.evaluados < MINIMO_DIAS) return 'pocos';
  if (r.puntualidad >= 95) return 'excelente';
  if (r.puntualidad >= 85) return 'bueno';
  if (r.puntualidad >= 70) return 'regular';
  return 'mejorar';
}

/**
 * De más a menos puntual. Desempata: menos faltas, menos minutos tarde y más días puntuales.
 * Quien tiene pocos días va al final, sin puesto. Con los mismos datos, comparten puesto.
 */
export function ordenar<T extends { nombre: string; r: ResumenPersona }>(filas: readonly T[]): (T & { puesto: number | null })[] {
  const apto = (f: T) => nivelDe(f.r) !== 'pocos';
  const comparar = (a: T, b: T) =>
    (b.r.puntualidad ?? 0) - (a.r.puntualidad ?? 0) ||
    a.r.faltas - b.r.faltas ||
    a.r.minutosTarde - b.r.minutosTarde ||
    b.r.puntuales - a.r.puntuales;
  const orden = [...filas].sort(
    (a, b) => Number(apto(b)) - Number(apto(a)) || comparar(a, b) || a.nombre.localeCompare(b.nombre),
  );
  let puesto = 0;
  return orden.map((f, i) => {
    if (!apto(f)) return { ...f, puesto: null };
    if (i === 0 || comparar(orden[i - 1], f) !== 0) puesto = i + 1;
    return { ...f, puesto };
  });
}
