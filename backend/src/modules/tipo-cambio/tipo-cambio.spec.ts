import { describe, expect, it } from 'vitest';
import { fechaBcrp, hoyLima, leerJsonBcrp, ultimoPublicado } from './tipo-cambio.module.js';

const json = {
  periods: [
    { name: '03.Dic.26', values: ['3.473', '3.477'] },
    { name: '04.Dic.26', values: ['3.474', '3.478'] },
    { name: '07.Dic.26', values: ['n.d.', 'n.d.'] },
    { name: '08.Dic.26', values: ['3.480', '3.485'] },
  ],
};

describe('tipo de cambio SBS', () => {
  it('lee las fechas del BCRP, incluido "Set"', () => {
    expect(fechaBcrp('01.Dic.26')).toBe('2026-12-01');
    expect(fechaBcrp('15.Set.25')).toBe('2025-09-15');
    expect(fechaBcrp('xx')).toBeNull();
  });

  it('toma el último día publicado en o antes de la fecha', () => {
    expect(ultimoPublicado(json, '2026-12-09')).toMatchObject({ fecha: '2026-12-08', compra: 3.48, venta: 3.485 });
    // El 07 no se publicó: vale el del 04
    expect(ultimoPublicado(json, '2026-12-07')).toMatchObject({ fecha: '2026-12-04', venta: 3.478 });
  });

  it('sin datos válidos devuelve null', () => {
    expect(ultimoPublicado({ periods: [{ name: '07.Dic.26', values: ['n.d.', 'n.d.'] }] }, '2026-12-09')).toBeNull();
    expect(ultimoPublicado({}, '2026-12-09')).toBeNull();
  });

  it('ignora el aviso HTML que el BCRP pega después del JSON', () => {
    const texto = `${JSON.stringify(json)}<br />\n<font size='1'><table class='xdebug-error'>Notice</table>`;
    expect(ultimoPublicado(leerJsonBcrp(texto), '2026-12-09')).toMatchObject({ venta: 3.485 });
    expect(leerJsonBcrp('<html>caído</html>')).toBeNull();
  });

  it('la fecha de hoy es la de Lima', () => {
    // 03:00 UTC del 10 es aún 22:00 del 9 en Lima
    expect(hoyLima(new Date('2026-12-10T03:00:00Z'))).toBe('2026-12-09');
  });
});
