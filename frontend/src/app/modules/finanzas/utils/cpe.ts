/**
 * Cálculos de comprobantes electrónicos, iguales a los de la base de datos (cpe_guardar):
 * valor de venta por ítem = cantidad × valor unitario (2 decimales); IGV = 18 % de la base gravada.
 * La pantalla los usa para mostrar totales antes de guardar; los definitivos los calcula la base.
 */
export type Afectacion = '10' | '20' | '30';

export interface ItemCalculo {
  cantidad: number;
  valorUnitario: number;
  afectacion: Afectacion;
}

export interface Totales {
  gravada: number;
  exonerada: number;
  inafecta: number;
  igv: number;
  total: number;
}

export const TASA_IGV = 0.18;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r6 = (n: number) => Math.round((n + Number.EPSILON) * 1e6) / 1e6;

export function valorVenta(i: ItemCalculo): number {
  return r2((Number(i.cantidad) || 0) * (Number(i.valorUnitario) || 0));
}

/** Precio con IGV → valor unitario sin IGV (6 decimales, como lo guarda la base). */
export function valorDesdePrecio(precio: number, afectacion: Afectacion): number {
  return afectacion === '10' ? r6((Number(precio) || 0) / (1 + TASA_IGV)) : r6(Number(precio) || 0);
}

export function precioDesdeValor(valor: number, afectacion: Afectacion): number {
  return afectacion === '10' ? r6((Number(valor) || 0) * (1 + TASA_IGV)) : r6(Number(valor) || 0);
}

export function totales(items: ItemCalculo[]): Totales {
  let gravada = 0;
  let exonerada = 0;
  let inafecta = 0;
  for (const i of items) {
    const v = valorVenta(i);
    if (i.afectacion === '10') gravada += v;
    else if (i.afectacion === '20') exonerada += v;
    else inafecta += v;
  }
  gravada = r2(gravada);
  exonerada = r2(exonerada);
  inafecta = r2(inafecta);
  const igv = r2(gravada * TASA_IGV);
  return { gravada, exonerada, inafecta, igv, total: r2(gravada + exonerada + inafecta + igv) };
}

/** Detracción en la moneda del comprobante: en soles sin decimales (como se deposita). */
export function detraccionDoc(total: number, porcentaje: number, moneda: 'PEN' | 'USD'): number {
  const m = (total * porcentaje) / 100;
  return moneda === 'PEN' ? Math.round(m) : r2(m);
}

/** Lo que el cliente paga a la empresa: total menos la detracción. */
export function netoACobrar(total: number, porcentaje: number, moneda: 'PEN' | 'USD'): number {
  return r2(total - (porcentaje > 0 ? detraccionDoc(total, porcentaje, moneda) : 0));
}

/** Reparte el neto en cuotas iguales (la última absorbe el redondeo). */
export function repartirCuotas(neto: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor((neto / n) * 100) / 100;
  const cuotas = Array.from({ length: n }, () => base);
  cuotas[n - 1] = r2(neto - base * (n - 1));
  return cuotas;
}

// ─── Monto en letras (leyenda obligatoria del comprobante) ─────────

const UNIDADES = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE',
  'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIUNO', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO',
  'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const DECENAS = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const CENTENAS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

function hasta999(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100);
  const r = n % 100;
  let s = CENTENAS[c] ?? '';
  if (r > 0) {
    const resto = r < 30 ? (UNIDADES[r] ?? '') : (DECENAS[Math.floor(r / 10)] ?? '') + (r % 10 ? ` Y ${UNIDADES[r % 10] ?? ''}` : '');
    s = s ? `${s} ${resto}` : resto;
  }
  return s;
}

export function enteroEnLetras(n: number): string {
  if (n === 0) return 'CERO';
  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const apocope = (s: string) => s.replace(/VEINTIUNO$/, 'VEINTIÚN').replace(/UNO$/, 'UN');
  const partes: string[] = [];
  if (millones) partes.push(millones === 1 ? 'UN MILLÓN' : `${apocope(enteroEnLetras(millones))} MILLONES`);
  if (miles) partes.push(miles === 1 ? 'MIL' : `${apocope(hasta999(miles))} MIL`);
  if (resto) partes.push(hasta999(resto));
  return partes.join(' ').replace(/\s+/g, ' ').trim();
}

export function montoEnLetras(monto: number, moneda: 'PEN' | 'USD'): string {
  const centimos = Math.round(monto * 100);
  const dec = String(centimos % 100).padStart(2, '0');
  return `${enteroEnLetras(Math.floor(centimos / 100))} CON ${dec}/100 ${moneda === 'USD' ? 'DÓLARES AMERICANOS' : 'SOLES'}`;
}
