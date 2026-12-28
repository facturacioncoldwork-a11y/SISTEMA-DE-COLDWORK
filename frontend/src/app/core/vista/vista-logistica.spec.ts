import { esVistaLogistica } from './vista-logistica.service';

describe('esVistaLogistica', () => {
  it('solo la usa quien trabaja únicamente en Logística', () => {
    expect(esVistaLogistica({ rol: 'trabajador', areas: ['logistica'] })).toBe(true);
  });

  it('no cambia nada para el dueño, el administrador ni las otras áreas', () => {
    expect(esVistaLogistica({ rol: 'dueno', areas: [] })).toBe(false);
    expect(esVistaLogistica({ rol: 'admin', areas: ['logistica'] })).toBe(false);
    expect(esVistaLogistica({ rol: 'trabajador', areas: ['ventas'] })).toBe(false);
    expect(esVistaLogistica({ rol: 'trabajador', areas: ['logistica', 'ventas'] })).toBe(false);
    expect(esVistaLogistica(null)).toBe(false);
  });
});
