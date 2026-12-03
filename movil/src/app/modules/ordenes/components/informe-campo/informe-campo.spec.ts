import { aNumero } from './informe-campo';

describe('aNumero', () => {
  it('acepta coma o punto decimal (teclado del celular)', () => {
    expect(aNumero('12,5')).toBe(12.5);
    expect(aNumero('12.5')).toBe(12.5);
    expect(aNumero(7)).toBe(7);
    expect(aNumero('0')).toBe(0);
  });
  it('vacío o inválido → null', () => {
    expect(aNumero('')).toBeNull();
    expect(aNumero(null)).toBeNull();
    expect(aNumero(undefined)).toBeNull();
    expect(aNumero('abc')).toBeNull();
  });
});
