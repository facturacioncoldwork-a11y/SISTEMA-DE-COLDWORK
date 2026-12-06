import type { Afectacion, ItemCpe } from './cpe-xml.js';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r6 = (n: number) => Math.round((n + Number.EPSILON) * 1e6) / 1e6;

/**
 * Importes de un ítem, igual que la base de datos (cpe_guardar):
 * valor de venta = cantidad × valor unitario; IGV 18 % solo si es gravado (afectación 10).
 */
export function calcularItem(i: { descripcion: string; codigo?: string; unidad: string; cantidad: number; valorUnitario: number; afectacion: Afectacion }): ItemCpe {
  const valorVenta = r2(i.cantidad * i.valorUnitario);
  const gravado = i.afectacion === '10';
  return {
    descripcion: i.descripcion,
    codigo: i.codigo ?? '',
    unidad: i.unidad,
    cantidad: i.cantidad,
    valorUnitario: i.valorUnitario,
    precioUnitario: gravado ? r6(i.valorUnitario * 1.18) : i.valorUnitario,
    afectacion: i.afectacion,
    valorVenta,
    igv: gravado ? r2(valorVenta * 0.18) : 0,
  };
}
