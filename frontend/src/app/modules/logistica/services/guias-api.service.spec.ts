import { UNIDADES_SUNAT, unidadSunat } from './guias-api.service';

describe('unidadSunat', () => {
  it('convierte las unidades del almacén al catálogo 03 de SUNAT', () => {
    expect(unidadSunat('UND')).toBe('NIU');
    expect(unidadSunat('kg')).toBe('KGM');
    expect(unidadSunat('BAL')).toBe('CY');
    expect(unidadSunat('GAL')).toBe('GLL');
    expect(unidadSunat('JGO')).toBe('SET');
    expect(unidadSunat('CAJA')).toBe('BX');
  });

  it('respeta un código que ya es de SUNAT y usa NIU si no la conoce', () => {
    expect(unidadSunat('MTR')).toBe('MTR');
    expect(unidadSunat('ROLLO')).toBe('NIU');
    expect(unidadSunat('')).toBe('NIU');
  });

  it('todas las unidades del catálogo tienen código de 2 o 3 caracteres', () => {
    for (const k of Object.keys(UNIDADES_SUNAT)) expect(k).toMatch(/^[A-Z0-9]{2,3}$/);
  });
});
