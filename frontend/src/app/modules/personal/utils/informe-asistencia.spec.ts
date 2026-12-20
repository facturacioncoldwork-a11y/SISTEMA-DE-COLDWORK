import { describe, expect, it } from 'vitest';
import type { Ausencia, Comision, Horario, Marca } from '../models/personal.model';
import { esLaborable, feriado } from './feriados';
import { diasPorPersona, ordenar, porciento, resumir, type PersonaInforme } from './informe-asistencia';

const horario: Horario = {
  entrada: '08:00', salida: '17:00', refrigerio: 60, refrigerioDesde: '12:00', refrigerioHasta: '15:00', tolerancia: 10,
  jornada: 480, metodos: { gps: true, codigo: true, manual: true }, radioOficina: 150, selfie: false, oficina: null,
};
const ana: PersonaInforme = { id: 'ana', nombre: 'Ana', cargo: '', activo: true };
const marca = (fecha: string, entrada = '08:00', extra: Partial<Marca> = {}): Marca => ({
  id: fecha, trabajadorId: 'ana', fecha, entrada, salida: '17:00', metodo: 'gps', lugar: 'Oficina', pendiente: false, salidaEnCampo: false, ...extra,
});
const ctx = { horario, hoy: '2026-12-16', ahoraMin: 7 * 60, sabado: true };
const dias = (m: Marca[], a: Ausencia[] = [], cambios = {}, persona = ana, c: Comision[] = []) =>
  diasPorPersona([persona], m, a, c, '2026-12-01', '2026-12-31', { ...ctx, ...cambios }).get('ana')!;
const el = (d: ReturnType<typeof dias>, f: string) => d.find((x) => x.fecha === f)!;

describe('feriados del Perú', () => {
  it('fijos y Semana Santa', () => {
    expect(feriado('2026-12-08')).toBe('Inmaculada Concepción');
    expect(feriado('2026-04-02')).toBe('Jueves Santo');
    expect(feriado('2026-04-03')).toBe('Viernes Santo');
    expect(feriado('2027-03-26')).toBe('Viernes Santo');
    expect(feriado('2026-04-01')).toBeNull();
  });
  it('domingo y feriado no son laborables; el sábado, según la empresa', () => {
    expect(esLaborable('2026-12-13')).toBe(false);
    expect(esLaborable('2026-12-25')).toBe(false);
    expect(esLaborable('2026-12-12')).toBe(true);
    expect(esLaborable('2026-12-12', false)).toBe(false);
  });
});

describe('informe de asistencia', () => {
  it('cuenta desde su primera marca y no pone falta en domingos, feriados ni días futuros', () => {
    const d = dias([marca('2026-12-04')]);
    expect(el(d, '2026-12-03').estado).toBe('nada');
    expect(el(d, '2026-12-05').estado).toBe('falta');
    expect(el(d, '2026-12-06').estado).toBe('libre');
    expect(el(d, '2026-12-08').estado).toBe('libre');
    expect(el(d, '2026-12-17').estado).toBe('nada');
  });

  it('si ya trabajaba el mes anterior, se cuenta desde el día 1', () => {
    expect(el(dias([marca('2026-11-27')]), '2026-12-01').estado).toBe('falta');
  });

  it('hoy es falta solo después de la hora de entrada más la tolerancia', () => {
    expect(el(dias([marca('2026-12-04')]), '2026-12-16').estado).toBe('nada');
    expect(el(dias([marca('2026-12-04')], [], { ahoraMin: 8 * 60 + 11 }), '2026-12-16').estado).toBe('falta');
  });

  it('lo justificado y lo pendiente no bajan la puntualidad', () => {
    const d = dias(
      [marca('2026-12-01'), marca('2026-12-02', '08:30'), marca('2026-12-04', '09:00', { pendiente: true })],
      [{ id: 'x', trabajadorId: 'ana', fecha: '2026-12-03', tipo: 'descanso_medico' }],
      { hoy: '2026-12-04' },
    );
    const r = resumir(d);
    expect(r).toMatchObject({ puntuales: 1, tardanzas: 1, minutosTarde: 30, faltas: 0, justificados: 1, pendientes: 1, evaluados: 2 });
    expect(r.puntualidad).toBe(50);
    expect(r.asistencia).toBe(100);
  });

  it('la comisión cuenta como día trabajado, no como falta, y no baja la puntualidad', () => {
    const comision: Comision[] = [{ id: 'c1', trabajadorId: 'ana', fecha: '2026-12-02', destino: 'Planta Arequipa' }];
    const d = dias([marca('2026-12-01')], [], { hoy: '2026-12-02' }, ana, comision);
    expect(el(d, '2026-12-02').estado).toBe('comision');
    const r = resumir(d);
    expect(r).toMatchObject({ puntuales: 1, faltas: 0, comisiones: 1, evaluados: 1 });
    expect(r.puntualidad).toBe(100);
  });

  it('una marca real gana a la comisión del mismo día', () => {
    const comision: Comision[] = [{ id: 'c1', trabajadorId: 'ana', fecha: '2026-12-01', destino: 'Obra' }];
    const d = dias([marca('2026-12-01', '08:30')], [], { hoy: '2026-12-01' }, ana, comision);
    expect(el(d, '2026-12-01').estado).toBe('tarde');
  });

  it('trabajar un domingo suma horas pero no puntualidad ni tardanza', () => {
    const r = resumir(dias([marca('2026-12-06', '10:00')], [], { hoy: '2026-12-06' }));
    expect(r.trabajados).toBe(360);
    expect(r).toMatchObject({ evaluados: 0, tardanzas: 0, puntualidad: null });
  });

  it('a quien ya no trabaja no se le siguen contando faltas', () => {
    const r = resumir(dias([marca('2026-12-01'), marca('2026-12-03')], [], {}, { ...ana, activo: false }));
    expect(r.faltas).toBe(1);
  });

  it('ordena por puntualidad, comparte puesto y deja al final a quien tiene pocos días', () => {
    const r = (puntuales: number, tardanzas: number, faltas = 0) => {
      const evaluados = puntuales + tardanzas + faltas;
      return { puntuales, tardanzas, minutosTarde: tardanzas * 20, faltas, justificados: 0, comisiones: 0, pendientes: 0, evaluados, trabajados: 0,
        asistencia: 100, puntualidad: (puntuales / evaluados) * 100 };
    };
    const o = ordenar([
      { nombre: 'Nuevo', r: r(2, 0) },
      { nombre: 'Tarde', r: r(5, 5) },
      { nombre: 'Beto', r: r(10, 0) },
      { nombre: 'Alba', r: r(10, 0) },
    ]);
    expect(o.map((x) => [x.nombre, x.puesto])).toEqual([['Alba', 1], ['Beto', 1], ['Tarde', 3], ['Nuevo', null]]);
  });

  it('99.6 % no se muestra como 100 %', () => {
    expect(porciento(99.6)).toBe('99 %');
    expect(porciento(100)).toBe('100 %');
    expect(porciento(null)).toBe('—');
  });
});
