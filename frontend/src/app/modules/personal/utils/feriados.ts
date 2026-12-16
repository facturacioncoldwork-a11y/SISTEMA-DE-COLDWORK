/**
 * Feriados nacionales del Perú (DL 713 y leyes 31381, 31530, 31788 y 31822).
 * No son días de trabajo: no cuentan como falta ni como día laborable.
 * Los feriados de una sola región y los días no laborables que decreta el Gobierno no están aquí.
 */
const FIJOS: Record<string, string> = {
  '01-01': 'Año Nuevo',
  '05-01': 'Día del Trabajo',
  '06-07': 'Batalla de Arica y Día de la Bandera',
  '06-29': 'San Pedro y San Pablo',
  '07-23': 'Día de la Fuerza Aérea',
  '07-28': 'Fiestas Patrias',
  '07-29': 'Fiestas Patrias',
  '08-06': 'Batalla de Junín',
  '08-30': 'Santa Rosa de Lima',
  '10-08': 'Combate de Angamos',
  '11-01': 'Todos los Santos',
  '12-08': 'Inmaculada Concepción',
  '12-09': 'Batalla de Ayacucho',
  '12-25': 'Navidad',
};

/** Domingo de Pascua (calendario gregoriano). */
export function pascua(anio: number): Date {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  return new Date(anio, mes - 1, ((h + l - 7 * m + 114) % 31) + 1);
}

/** Nombre del feriado de esa fecha (AAAA-MM-DD), o null si no lo es. */
export function feriado(fecha: string): string | null {
  const fijo = FIJOS[fecha.slice(5)];
  if (fijo) return fijo;
  const mes = fecha.slice(5, 7);
  if (mes !== '03' && mes !== '04') return null; // Semana Santa siempre cae en marzo o abril
  const p = pascua(Number(fecha.slice(0, 4)));
  const [a, m, d] = fecha.split('-').map(Number);
  const dias = Math.round((p.getTime() - new Date(a, m - 1, d).getTime()) / 86_400_000);
  return dias === 3 ? 'Jueves Santo' : dias === 2 ? 'Viernes Santo' : null;
}

/** ¿Ese día se trabaja? Nunca domingos ni feriados; el sábado, según la empresa. */
export function esLaborable(fecha: string, sabado = true): boolean {
  const dia = new Date(`${fecha}T12:00:00`).getDay();
  return dia !== 0 && (sabado || dia !== 6) && !feriado(fecha);
}
