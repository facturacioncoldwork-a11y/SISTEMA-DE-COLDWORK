import { describe, expect, it } from 'vitest';
import type { ProductoCatalogo } from '../services/catalogo-api.service';
import { faltante, lineasDesdeCatalogo, monedaDeSeleccion, unidadCotizacion } from './catalogo';

const producto = (cambios: Partial<ProductoCatalogo> = {}): ProductoCatalogo => ({
  id: 'p1',
  sku: 'GAS-404',
  nombre: 'Refrigerante R-404A',
  descripcion: '',
  tipo: 'gas_refrigerante',
  marca: 'Chemours',
  unidad: 'KG',
  disponible: 10,
  precioVenta: 85,
  monedaVenta: 'PEN',
  ...cambios,
});

describe('catálogo de ventas', () => {
  it('convierte la unidad del inventario a la de la cotización', () => {
    expect(unidadCotizacion('UND')).toBe('UND.');
    expect(unidadCotizacion('kg')).toBe('KG');
    expect(unidadCotizacion('CAJA')).toBe('UND.');
  });

  it('arma las líneas con nombre, marca, cantidad y precio de venta', () => {
    const [l] = lineasDesdeCatalogo([{ producto: producto(), cantidad: 3 }]);
    expect(l).toMatchObject({
      descripcion: 'Refrigerante R-404A · Chemours',
      unidad: 'KG',
      cantidad: 3,
      precio: 85,
      costo: null,
    });
  });

  it('un producto sin precio entra en 0 y los de cantidad 0 no entran', () => {
    const lineas = lineasDesdeCatalogo([
      { producto: producto({ precioVenta: null }), cantidad: 1 },
      { producto: producto({ id: 'p2' }), cantidad: 0 },
    ]);
    expect(lineas).toHaveLength(1);
    expect(lineas[0].precio).toBe(0);
  });

  it('la moneda es la de los productos con precio; mezcladas no se puede', () => {
    expect(monedaDeSeleccion([{ producto: producto({ monedaVenta: 'USD' }), cantidad: 1 }])).toBe(
      'USD',
    );
    expect(
      monedaDeSeleccion([
        { producto: producto({ precioVenta: null, monedaVenta: 'USD' }), cantidad: 1 },
      ]),
    ).toBe('PEN');
    expect(
      monedaDeSeleccion([
        { producto: producto(), cantidad: 1 },
        { producto: producto({ id: 'p2', monedaVenta: 'USD' }), cantidad: 1 },
      ]),
    ).toBeNull();
  });

  it('calcula lo que falta comprar para atender el pedido', () => {
    expect(faltante({ producto: producto({ disponible: 10 }), cantidad: 4 })).toBe(0);
    expect(faltante({ producto: producto({ disponible: 2.5 }), cantidad: 4 })).toBe(1.5);
  });
});
