import type { LineaCot, MonedaCot } from '../../servicios/models/cotizacion.model';
import type { ProductoCatalogo } from '../services/catalogo-api.service';

/** Unidades que conoce el editor de cotizaciones. */
const UNIDADES_COT = [
  'UND.',
  'GLB.',
  'SERV.',
  'M',
  'M2',
  'ML',
  'KG',
  'JGO.',
  'SIS.',
  'PAQ.',
  'UNIDAD',
];

/** "UND" del inventario → "UND." de la cotización; si no la conoce, "UND.". */
export function unidadCotizacion(unidad: string): string {
  const u = unidad.trim().toUpperCase().replace('.', '');
  return UNIDADES_COT.find((x) => x.replace('.', '') === u) ?? 'UND.';
}

export interface Elegido {
  producto: ProductoCatalogo;
  cantidad: number;
}

/**
 * Moneda de una cotización armada desde el catálogo: la de los productos con precio.
 * `null` = hay soles y dólares mezclados (no se puede sumar en una sola cotización).
 */
export function monedaDeSeleccion(elegidos: Elegido[]): MonedaCot | null {
  const monedas = new Set(
    elegidos.filter((e) => e.producto.precioVenta !== null).map((e) => e.producto.monedaVenta),
  );
  if (monedas.size > 1) return null;
  return [...monedas][0] ?? 'PEN';
}

/** Líneas de la cotización: un producto sin precio entra en 0 para que el vendedor lo complete. */
export function lineasDesdeCatalogo(elegidos: Elegido[]): LineaCot[] {
  return elegidos
    .filter((e) => e.cantidad > 0)
    .map((e) => ({
      id: crypto.randomUUID(),
      descripcion: [e.producto.nombre, e.producto.marca].filter(Boolean).join(' · ').slice(0, 300),
      unidad: unidadCotizacion(e.producto.unidad),
      cantidad: e.cantidad,
      precio: e.producto.precioVenta ?? 0,
      costo: null,
    }));
}

/** Lo que falta para atender el pedido con el stock actual (0 = alcanza). */
export function faltante(e: Elegido): number {
  return Math.max(0, Math.round((e.cantidad - e.producto.disponible) * 1000) / 1000);
}
