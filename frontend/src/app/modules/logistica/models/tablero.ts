import {
  nivelStock,
  type Llegada,
  type OrdenCompra,
  type Producto,
  type Salida,
} from './logistica.model';
import { diaLocal, diasEntre, seguimiento } from './plazos';

/** La API devuelve los últimos 200 documentos: más atrás el mes estaría incompleto. */
export const TOPE_DOCUMENTOS = 200;

export interface MesMovimientos {
  /** YYYY-MM */
  mes: string;
  entradas: number;
  salidas: number;
}

/** Entradas y salidas por mes, a costo. Las transferencias no cuentan: el stock no sale de la empresa. */
export function porMes(llegadas: Llegada[], salidas: Salida[], hoy: string, meses = 6): MesMovimientos[] {
  const [a, m] = hoy.split('-').map(Number);
  const lista = Array.from({ length: meses }, (_, i) => {
    const d = new Date(a, m - 1 - (meses - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  // Mes más antiguo que se conoce completo
  const completoDesde = [llegadas, salidas]
    .filter((l) => l.length >= TOPE_DOCUMENTOS)
    .map((l) => l.reduce((min, x) => (x.fecha < min ? x.fecha : min), l[0].fecha))
    .map((f) => diaLocal(f).slice(0, 7))
    .sort()
    .at(-1);
  return lista
    .filter((mes) => !completoDesde || mes > completoDesde)
    .map((mes) => ({
      mes,
      entradas: llegadas.filter((l) => diaLocal(l.fecha).startsWith(mes)).reduce((t, l) => t + l.total, 0),
      salidas: salidas
        .filter((s) => s.motivo !== 'transferencia' && diaLocal(s.fecha).startsWith(mes))
        .reduce((t, s) => t + s.total, 0),
    }));
}

export interface ProductoSalida {
  id: string;
  nombre: string;
  valor: number;
}

/** Los productos que más salieron (a costo) en los últimos días. */
export function masSalen(salidas: Salida[], hoy: string, dias = 90, tope = 10): ProductoSalida[] {
  const suma = new Map<string, ProductoSalida>();
  for (const s of salidas) {
    if (s.motivo === 'transferencia' || diasEntre(diaLocal(s.fecha), hoy) > dias) continue;
    for (const l of s.lineas) {
      const p = suma.get(l.productoId) ?? { id: l.productoId, nombre: l.nombre, valor: 0 };
      p.valor += l.cantidad * l.costoUnitario;
      suma.set(l.productoId, p);
    }
  }
  return [...suma.values()].sort((a, b) => b.valor - a.valor).slice(0, tope);
}

export interface EstadoStock {
  normal: number;
  porAgotarse: number;
  agotado: number;
}

/** Cuántos productos están bien, por agotarse o agotados. Sin mínimo no hay alarma. */
export function estadoStock(productos: Producto[]): EstadoStock {
  const e: EstadoStock = { normal: 0, porAgotarse: 0, agotado: 0 };
  for (const p of productos) {
    const n = nivelStock(p.stockTotal, p.stockMinimo);
    if (n === 'agotado') e.agotado++;
    else if (n === 'critico' || n === 'bajo') e.porAgotarse++;
    else e.normal++;
  }
  return e;
}

export function resumenOrdenes(ordenes: OrdenCompra[], hoy: string) {
  const enCamino = ordenes.filter((o) => o.estado === 'enviada' || o.estado === 'parcial');
  const borradores = ordenes.filter((o) => o.estado === 'borrador').length;
  return {
    abiertas: enCamino.length + borradores,
    borradores,
    enCamino: enCamino.length,
    atrasadas: enCamino.filter((o) => seguimiento(o, hoy).llegada === 'atrasada').length,
  };
}
