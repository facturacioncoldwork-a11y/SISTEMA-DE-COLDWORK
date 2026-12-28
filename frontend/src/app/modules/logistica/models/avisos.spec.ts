import { describe, expect, it } from 'vitest';
import { novedades, pedidoDe, porResolver, type DatosAvisos } from './avisos';
import type { Llegada, OrdenCompra, Producto } from './logistica.model';

const HOY = '2026-12-28';
const producto = (p: Partial<Producto>) =>
  ({ id: 'p1', nombre: 'Tubería', unidad: 'M', activo: true, stockMinimo: 10, stockTotal: 50, ...p }) as Producto;
const orden = (o: Partial<OrdenCompra>) =>
  ({
    id: 'o1',
    codigo: 'OC-1',
    estado: 'enviada',
    proveedor: { razonSocial: 'Andinos' },
    fecha: '2026-12-01T15:00:00Z',
    entregaDesde: '2026-12-20',
    entregaHasta: '2026-12-24',
    items: [{ productoId: 'p1', cantidad: 5, cantidadRecibida: 0 }],
    ...o,
  }) as OrdenCompra;
const datos = (d: Partial<DatosAvisos>): DatosAvisos => ({
  productos: [],
  ordenes: [],
  llegadas: [],
  guias: [],
  rendiciones: [],
  ...d,
});
const ids = (d: Partial<DatosAvisos>) => porResolver(datos(d), HOY).map((a) => a.id);

describe('avisos por resolver', () => {
  it('avisa lo agotado y la compra atrasada', () => {
    expect(ids({ productos: [producto({ stockTotal: 0 })], ordenes: [orden({})] })).toEqual([
      'atrasada:o1',
      'agotado:p1',
    ]);
  });

  it('no avisa si hay stock, si no tiene mínimo o si está inactivo', () => {
    expect(
      ids({
        productos: [
          producto({}),
          producto({ stockTotal: 0, stockMinimo: 0 }),
          producto({ stockTotal: 0, activo: false }),
        ],
      }),
    ).toEqual([]);
  });

  it('una orden recibida o anulada ya no atrasa', () => {
    expect(ids({ ordenes: [orden({ estado: 'recibida' }), orden({ estado: 'anulada' })] })).toEqual([]);
  });

  it('una orden enviada pesa más que un borrador', () => {
    const lista = [orden({ id: 'b', estado: 'borrador' }), orden({ id: 'e' })];
    expect(pedidoDe('p1', lista)?.id).toBe('e');
    expect(pedidoDe('otro', lista)).toBeUndefined();
  });
});

describe('novedades', () => {
  it('muestra lo de los últimos 7 días, lo más nuevo primero', () => {
    const llegada = (id: string, fecha: string) =>
      ({ id, codigo: id, fecha, almacen: { nombre: 'Principal' } }) as Llegada;
    const n = novedades(
      datos({
        llegadas: [
          llegada('vieja', '2026-12-10T15:00:00Z'),
          llegada('ayer', '2026-12-27T15:00:00Z'),
          llegada('hoy', '2026-12-28T15:00:00Z'),
        ],
      }),
      HOY,
    );
    expect(n.map((a) => a.id)).toEqual(['llegada:hoy', 'llegada:ayer']);
    expect(n[1].detalle).toContain('Ayer');
  });
});
