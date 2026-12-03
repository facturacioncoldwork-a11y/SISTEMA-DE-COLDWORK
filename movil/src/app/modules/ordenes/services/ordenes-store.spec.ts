import { informeVacio } from '../utils/ordenes';
import { datosDe } from './ordenes-store.service';

describe('datosDe', () => {
  it('no manda lo que pone el servidor (id, número, versión) y la hora vacía va como null', () => {
    const d = datosDe({
      id: 'x',
      numero: 'OT-000009',
      version: 3,
      clienteId: 'c',
      equipoId: 'e',
      tipo: 'correctivo',
      prioridad: 'alta',
      tecnicos: ['t'],
      fecha: '2026-12-03',
      hora: '',
      descripcion: 'd',
      estado: 'en_curso',
      informe: informeVacio(),
    });
    expect(d).not.toHaveProperty('id');
    expect(d).not.toHaveProperty('numero');
    expect(d).not.toHaveProperty('version');
    expect(d.hora).toBeNull();
    expect(d.estado).toBe('en_curso');
  });
});
