import { describe, expect, it } from 'vitest';
import type { Llegada, Producto, Salida } from './logistica.model';
import { estadoStock, masSalen, porMes, TOPE_DOCUMENTOS } from './tablero';

const HOY = '2026-12-28';
const llegada = (fecha: string, total: number) => ({ fecha, total }) as Llegada;
const salida = (fecha: string, total: number, motivo = 'venta') =>
  ({
    fecha,
    total,
    motivo,
    lineas: [{ productoId: 'p', nombre: 'Gas', cantidad: 2, costoUnitario: total / 2 }],
  }) as Salida;

describe('dashboard de Logística', () => {
  it('suma por mes y no cuenta las transferencias', () => {
    const m = porMes(
      [llegada('2026-12-02T15:00:00Z', 100), llegada('2026-11-02T15:00:00Z', 40)],
      [salida('2026-12-03T15:00:00Z', 30), salida('2026-12-04T15:00:00Z', 500, 'transferencia')],
      HOY,
    );
    expect(m).toHaveLength(6);
    expect(m[5]).toEqual({ mes: '2026-12', entradas: 100, salidas: 30 });
    expect(m[4].entradas).toBe(40);
  });

  it('un movimiento de la noche queda en su mes local, no en el siguiente', () => {
    const noche = new Date(2026, 10, 30, 21).toISOString();
    const m = porMes([llegada(noche, 10)], [], HOY);
    expect(m.find((x) => x.mes === '2026-11')?.entradas).toBe(10);
  });

  it('oculta los meses que la API ya no trae completos', () => {
    const muchas = Array.from({ length: TOPE_DOCUMENTOS }, () => llegada('2026-11-15T15:00:00Z', 1));
    expect(porMes(muchas, [], HOY).map((x) => x.mes)).toEqual(['2026-12']);
  });

  it('ordena los productos que más salen en 90 días', () => {
    const l = masSalen([salida('2026-12-03T15:00:00Z', 30), salida('2026-01-03T15:00:00Z', 900)], HOY);
    expect(l).toEqual([{ id: 'p', nombre: 'Gas', valor: 30 }]);
  });

  it('separa agotado, por agotarse y normal', () => {
    const p = (stockTotal: number, stockMinimo = 10) => ({ stockTotal, stockMinimo }) as Producto;
    expect(estadoStock([p(0), p(5), p(100)])).toEqual({ normal: 1, porAgotarse: 1, agotado: 1 });
  });
});
