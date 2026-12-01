import { describe, expect, it } from 'vitest';
import { asientoRendicion } from './rendiciones-api.service';

describe('asiento de la rendición', () => {
  it('separa el IGV de las facturas, agrupa por cuenta y cuadra contra 1413', () => {
    const l = asientoRendicion([
      { categoria: 'alimentacion', total: 118, igv: 18 }, // factura
      { categoria: 'alimentacion', total: 35, igv: 0 }, // boleta
      { categoria: 'alojamiento', total: 120, igv: 0 },
      { categoria: 'movilidad', total: 20, igv: 0 },
      { categoria: 'transporte', total: 90, igv: 0 },
    ]);
    const por = Object.fromEntries(l.map((x) => [x.cuenta, x]));
    expect(por['6314'].debe).toBe(135);
    expect(por['6313'].debe).toBe(120);
    expect(por['6311'].debe).toBe(110); // pasajes + movilidad
    expect(por['40111'].debe).toBe(18);
    expect(por['1413'].haber).toBe(383);
    expect(l.reduce((s, x) => s + x.debe, 0)).toBe(l.reduce((s, x) => s + x.haber, 0));
  });

  it('en dólares convierte a soles con el tipo de cambio', () => {
    const l = asientoRendicion([{ categoria: 'otros', total: 100, igv: 0 }], 3.75);
    expect(l.find((x) => x.cuenta === '6315')!.debe).toBe(375);
    expect(l.find((x) => x.cuenta === '1413')!.haber).toBe(375);
  });
});
