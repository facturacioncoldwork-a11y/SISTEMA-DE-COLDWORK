import { detraccionDoc, montoEnLetras, netoACobrar, precioDesdeValor, repartirCuotas, totales, valorDesdePrecio } from './cpe';

describe('comprobantes electrónicos: cálculos', () => {
  it('suma por afectación y calcula el IGV sobre la base gravada', () => {
    const t = totales([
      { cantidad: 2, valorUnitario: 50, afectacion: '10' },
      { cantidad: 1, valorUnitario: 30, afectacion: '20' },
      { cantidad: 3, valorUnitario: 10, afectacion: '30' },
    ]);
    expect(t).toEqual({ gravada: 100, exonerada: 30, inafecta: 30, igv: 18, total: 178 });
  });

  it('redondea el IGV del total, no el de cada línea', () => {
    const t = totales([
      { cantidad: 1, valorUnitario: 0.05, afectacion: '10' },
      { cantidad: 1, valorUnitario: 0.05, afectacion: '10' },
    ]);
    expect(t.igv).toBe(0.02);
    expect(t.total).toBe(0.12);
  });

  it('convierte entre precio con IGV y valor sin IGV', () => {
    expect(valorDesdePrecio(118, '10')).toBe(100);
    expect(precioDesdeValor(100, '10')).toBe(118);
    expect(valorDesdePrecio(50, '20')).toBe(50);
  });

  it('detracción en soles sin decimales y neto a cobrar', () => {
    expect(detraccionDoc(1180, 12, 'PEN')).toBe(142);
    expect(netoACobrar(1180, 12, 'PEN')).toBe(1038);
    expect(detraccionDoc(1180, 12, 'USD')).toBe(141.6);
    expect(netoACobrar(1180, 0, 'PEN')).toBe(1180);
  });

  it('reparte cuotas que suman exactamente el neto', () => {
    const c = repartirCuotas(1000, 3);
    expect(c).toEqual([333.33, 333.33, 333.34]);
    expect(c.reduce((a, b) => a + b, 0)).toBeCloseTo(1000, 2);
  });

  it('escribe el monto en letras', () => {
    expect(montoEnLetras(118, 'PEN')).toBe('CIENTO DIECIOCHO CON 00/100 SOLES');
    expect(montoEnLetras(21_000.5, 'USD')).toBe('VEINTIÚN MIL CON 50/100 DÓLARES AMERICANOS');
    expect(montoEnLetras(1_001_100, 'PEN')).toBe('UN MILLÓN MIL CIEN CON 00/100 SOLES');
  });
});
