import { describe, expect, it } from 'vitest';
import type { Cotizacion, SeccionCot } from '../models/cotizacion.model';
import { hitosConMonto, lineasResumen, numeroCotizacion, problemasCotizacion, subtotalGrupo, subtotalSeccion, sumaHitos, totalesCotizacion, totalLinea, venceEl } from './cotizacion';

const base: Cotizacion = {
  id: 'x',
  serie: 'PROY',
  numero: 'YG-PROY202600098',
  clienteId: 'c1',
  atencion: '',
  celular: '',
  proyecto: 'Packing uva',
  ubicacion: '',
  fecha: '2026-08-31',
  validezDias: 5,
  moneda: 'USD',
  tiempoEntrega: '',
  notas: '',
  detraccion: 12,
  estado: 'borrador',
  hitos: [
    { id: 'h1', descripcion: '1.er adelanto con la orden', porcentaje: 40 },
    { id: 'h2', descripcion: '2.º adelanto según valorización', porcentaje: 50 },
    { id: 'h3', descripcion: 'Saldo con la entrega', porcentaje: 10 },
  ],
  secciones: [
    {
      id: 's1',
      titulo: 'Cámara #1',
      lineas: [
        { id: 'l1', descripcion: 'Unidad condensadora 12 HP', unidad: 'UND.', cantidad: 2, precio: 12250, costo: 10412.5 },
        // En el Excel este precio quedaba con decimales infinitos (4797/0.85)
        { id: 'l2', descripcion: 'Componentes del sistema', unidad: 'GLB.', cantidad: 1, precio: 5643.529411764706 },
      ],
    },
  ],
};

describe('cotización', () => {
  it('redondea cada línea a céntimos antes de sumar e incluye IGV 18 %', () => {
    const t = totalesCotizacion(base);
    expect(t.valorVenta).toBe(30143.53);
    expect(t.igv).toBe(5425.84);
    expect(t.total).toBe(35569.37);
  });

  it('total de línea como el Excel: cantidad × precio exacto (60 × 42.353 = 2,541.18)', () => {
    expect(totalLinea({ cantidad: 60, precio: 42.353 })).toBe(2541.18);
    expect(totalLinea({ cantidad: 3, precio: 9, tipo: 'texto' })).toBe(0);
  });

  it('con hoja de detalle: el resumen se arma solo (desglosado y resumido en GLB.)', () => {
    const s: SeccionCot = {
      id: 'a',
      titulo: 'Cámara #1',
      lineas: [],
      grupos: [
        {
          id: 'g1',
          titulo: 'Equipos de frío',
          resumir: false,
          lineas: [
            { id: '1', descripcion: '- Unidad Cond. 12HP', unidad: 'u.', cantidad: 2, precio: 12250 },
            { id: '2', descripcion: 'Incluye:', unidad: '', cantidad: 0, precio: 0, tipo: 'texto' },
            { id: '3', descripcion: 'Compresor Bitzer', unidad: '', cantidad: 0, precio: 0, tipo: 'texto', sangria: 1 },
          ],
        },
        {
          id: 'g2',
          titulo: 'Montaje',
          resumir: true,
          lineas: [
            { id: '4', descripcion: 'Materiales', unidad: 'glb.', cantidad: 1, precio: 600 },
            { id: '5', descripcion: 'Tubería FN', unidad: 'glb.', cantidad: 1, precio: 0 },
            { id: '6', descripcion: 'Instalación', unidad: 'glb.', cantidad: 1, precio: 300 },
          ],
        },
      ],
    };
    const r = lineasResumen(s);
    expect(r.map((l) => [l.descripcion, l.unidad, l.cantidad, l.precio])).toEqual([
      ['Equipos de frío', '', 0, 0],
      ['- Unidad Cond. 12HP', 'u.', 2, 12250],
      ['Montaje', 'GLB.', 1, 900],
    ]);
    expect(subtotalGrupo(s.grupos![1])).toBe(900);
    expect(subtotalSeccion(s)).toBe(25400);
  });

  it('margen solo con las líneas que tienen costo', () => {
    expect(totalesCotizacion(base).margen).toBe(15);
  });

  it('forma de pago 40/50/10: suma 100 % y el último hito absorbe los céntimos', () => {
    expect(sumaHitos(base.hitos)).toBe(100);
    expect(hitosConMonto(base.hitos, 246407.21).map((x) => x.monto)).toEqual([98562.88, 123203.61, 24640.72]);
    // Tercios: el último absorbe el céntimo que sobra
    const tercios = hitosConMonto(
      [
        { id: 'a', descripcion: 'A', porcentaje: 33.33 },
        { id: 'b', descripcion: 'B', porcentaje: 33.33 },
        { id: 'c', descripcion: 'C', porcentaje: 33.34 },
      ],
      100,
    );
    expect(tercios.map((x) => x.monto)).toEqual([33.33, 33.33, 33.34]);
  });

  it('número con el formato de la empresa (correlativo compartido)', () => {
    expect(numeroCotizacion('SERV', 2026, 99)).toBe('YG-SERV202600099');
  });

  it('no deja enviar si la forma de pago no suma 100 % o falta el cliente', () => {
    expect(problemasCotizacion(base)).toEqual([]);
    const mal = { ...base, clienteId: '', hitos: [{ id: 'h', descripcion: 'Adelanto', porcentaje: 60 }] };
    expect(problemasCotizacion(mal)).toEqual(['Elige el cliente (con su RUC).', 'La forma de pago suma 60 %: debe sumar 100 %.']);
  });

  it('fecha de vencimiento según la validez', () => {
    expect(venceEl(base)).toBe('2026-09-05');
  });
});
