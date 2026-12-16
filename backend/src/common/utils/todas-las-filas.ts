import { datosOError } from './errores-supabase.js';

/** Supabase entrega como máximo 1000 filas por consulta, aunque se pida un límite mayor. */
const POR_PAGINA = 1000;

/**
 * Lee TODAS las filas de una consulta, de 1000 en 1000. Sin esto, un listado largo (asistencia
 * de un trimestre, ventas del año) llegaría cortado y sus totales saldrían mal sin ningún aviso.
 * La consulta debe tener un orden que no se repita (terminar en `id`) para no saltar ni duplicar filas.
 */
export async function todasLasFilas<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: Parameters<typeof datosOError>[0]['error'] }>,
  maximo: number,
): Promise<T[]> {
  const filas: T[] = [];
  while (filas.length < maximo) {
    const desde = filas.length;
    const hasta = Math.min(desde + POR_PAGINA, maximo) - 1;
    const lote = (datosOError(await pagina(desde, hasta)) as T[] | null) ?? [];
    filas.push(...lote);
    if (lote.length < hasta - desde + 1) break;
  }
  return filas;
}
