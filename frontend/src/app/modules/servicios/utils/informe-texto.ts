import type { Foto } from '../models/servicios.model';

/**
 * Texto del técnico → pasos del informe: una línea = un paso. Quita la numeración o viñeta que
 * el técnico haya escrito a mano ("1.", "2)", "-", "•") para no duplicarla en el PDF.
 */
export function pasos(texto: string | null | undefined): string[] {
  return (texto ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:\d{1,3}\s*[.)-]|[-•*·])(?!\d)\s*/, '').trim())
    .filter(Boolean);
}

/** Partes con dato unidas con " · " ("Compresor · CMP-01"); "—" si no hay ninguna. */
export function unir(...partes: (string | null | undefined)[]): string {
  return partes.map((p) => (p ?? '').trim()).filter(Boolean).join(' · ') || '—';
}

/** '2026-10-28T08:15' → '28/10/2026 08:15'; solo fecha si no hay hora; '—' si no hay nada. */
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  const fecha = iso.slice(0, 10).split('-').reverse().join('/');
  return iso.length > 10 ? `${fecha} ${iso.slice(11, 16)}` : fecha;
}

const ORDEN_ETAPA: Record<Foto['etapa'], number> = { antes: 0, durante: 1, despues: 2 };
export const NOMBRE_ETAPA: Record<Foto['etapa'], string> = { antes: 'Antes', durante: 'Durante', despues: 'Después' };

/** Fotos en el orden del servicio: antes, durante y después (dentro de cada etapa, como se tomaron). */
export function fotosEnOrden<T extends Pick<Foto, 'etapa'>>(fotos: T[]): T[] {
  return fotos
    .map((f, i) => ({ f, i }))
    .sort((a, b) => ORDEN_ETAPA[a.f.etapa] - ORDEN_ETAPA[b.f.etapa] || a.i - b.i)
    .map((x) => x.f);
}
