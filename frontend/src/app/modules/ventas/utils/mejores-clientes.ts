import { redondear } from '../../../core/utils/montos';
import type { Comprobante, Pendiente } from '../../finanzas/models/finanzas.model';

/**
 * Mejores clientes de un periodo, con las ventas registradas (facturas, boletas y notas).
 *  - Montos SIN IGV y en soles (los dólares, al tipo de cambio de cada comprobante).
 *  - Las notas de crédito restan y lo anulado no cuenta.
 *  - La deuda es la de HOY, aunque la venta sea de otro periodo.
 */
export type Categoria = 'principal' | 'importante' | 'ocasional';

export const CATEGORIAS: Record<Categoria, { nombre: string; clase: string }> = {
  principal: { nombre: 'Principal', clase: 'ok' },
  importante: { nombre: 'Importante', clase: 'bajo' },
  ocasional: { nombre: 'Ocasional', clase: 'sin-punto' },
};

export interface ClienteRanking {
  id: string;
  nombre: string;
  documento: string;
  puesto: number;
  /** Comprado en soles, sin IGV. */
  comprado: number;
  /** Facturas y boletas (sin contar notas). */
  compras: number;
  ultima: string;
  /** Parte de la venta total del periodo (0 a 100). */
  parte: number;
  categoria: Categoria;
  /** Lo que debe hoy, en soles, y cuánto de eso ya venció. */
  debe: number;
  vencido: number;
  diasAtraso: number;
}

export interface Ranking {
  clientes: ClienteRanking[];
  total: number;
  /** Comprobantes en dólares sin tipo de cambio: no se pueden sumar y se avisa. */
  sinCambio: number;
}

const NOTA_CREDITO = '07';
const NOTA_DEBITO = '08';

function cambio(c: Pick<Comprobante, 'moneda' | 'tipoCambio'>): number | null {
  if (c.moneda === 'PEN') return 1;
  return c.tipoCambio && c.tipoCambio > 0 ? c.tipoCambio : null;
}

export function mejoresClientes(comprobantes: readonly Comprobante[], pendientes: readonly Pendiente[]): Ranking {
  const mapa = new Map<string, Omit<ClienteRanking, 'puesto' | 'parte' | 'categoria'>>();
  let sinCambio = 0;

  for (const c of comprobantes) {
    if (c.operacion !== 'venta' || c.estado !== 'registrado') continue;
    const tc = cambio(c);
    if (tc === null) {
      sinCambio++;
      continue;
    }
    const x = mapa.get(c.terceroId) ?? {
      id: c.terceroId, nombre: c.terceroNombre, documento: c.terceroDocumento,
      comprado: 0, compras: 0, ultima: '', debe: 0, vencido: 0, diasAtraso: 0,
    };
    const signo = c.tipoDoc === NOTA_CREDITO ? -1 : 1;
    x.comprado += signo * (c.baseGravada + c.noGravada) * tc;
    if (c.tipoDoc !== NOTA_CREDITO && c.tipoDoc !== NOTA_DEBITO) {
      x.compras++;
      if (c.fechaEmision > x.ultima) x.ultima = c.fechaEmision;
    }
    mapa.set(c.terceroId, x);
  }

  for (const p of pendientes) {
    const x = mapa.get(p.terceroId);
    const tc = cambio(p);
    if (!x || tc === null || p.tipoDoc === NOTA_CREDITO) continue;
    x.debe += p.pendiente * tc;
    if (p.diasVencido > 0) {
      x.vencido += p.pendiente * tc;
      x.diasAtraso = Math.max(x.diasAtraso, p.diasVencido);
    }
  }

  // Solo quien compró de verdad en el periodo (una nota de crédito puede dejarlo en cero)
  const orden = [...mapa.values()]
    .filter((x) => x.comprado > 0.004)
    .sort((a, b) => b.comprado - a.comprado || b.compras - a.compras || a.nombre.localeCompare(b.nombre));
  const total = orden.reduce((s, x) => s + x.comprado, 0);

  // Regla 80/15/5: los que juntos hacen el 80 % de la venta son los principales
  let antes = 0;
  const clientes = orden.map((x, i): ClienteRanking => {
    const previo = total ? (antes / total) * 100 : 0;
    antes += x.comprado;
    return {
      ...x,
      comprado: redondear(x.comprado),
      debe: redondear(x.debe),
      vencido: redondear(x.vencido),
      puesto: i + 1,
      parte: total ? (x.comprado / total) * 100 : 0,
      categoria: previo < 80 ? 'principal' : previo < 95 ? 'importante' : 'ocasional',
    };
  });
  return { clientes, total: redondear(total), sinCambio };
}
