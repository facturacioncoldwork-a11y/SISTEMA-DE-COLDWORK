import { describe, expect, it } from 'vitest';
import { fechaHora, fotosEnOrden, pasos, unir } from './informe-texto';

describe('texto del informe', () => {
  it('una línea es un paso y se quita la numeración escrita a mano', () => {
    expect(pasos('1. Se alistó las herramientas\n2) Limpieza del compresor\n\n- Bruñido de cilindros\n• Cambio de bocinas\n  Cambio de pistones  ')).toEqual([
      'Se alistó las herramientas',
      'Limpieza del compresor',
      'Bruñido de cilindros',
      'Cambio de bocinas',
      'Cambio de pistones',
    ]);
  });

  it('no confunde un número del texto con la numeración', () => {
    expect(pasos('Se cargó 2.5 kg de R-404A')).toEqual(['Se cargó 2.5 kg de R-404A']);
    expect(pasos('3 filtros cambiados')).toEqual(['3 filtros cambiados']);
    expect(pasos('2.5 kg de gas cargados\n-18 °C en cámara\n1.Sin espacio')).toEqual(['2.5 kg de gas cargados', '-18 °C en cámara', 'Sin espacio']);
    expect(pasos('')).toEqual([]);
    expect(pasos(undefined)).toEqual([]);
  });

  it('une solo las partes con dato', () => {
    expect(unir('Compresor', '')).toBe('Compresor');
    expect(unir('Compresor', 'CMP-01')).toBe('Compresor · CMP-01');
    expect(unir('', null, undefined)).toBe('—');
  });

  it('fecha y hora al estilo peruano', () => {
    expect(fechaHora('2026-10-28T08:15')).toBe('28/10/2026 08:15');
    expect(fechaHora('2026-10-29')).toBe('29/10/2026');
    expect(fechaHora(undefined)).toBe('—');
  });

  it('fotos en orden: antes, durante y después', () => {
    const f = fotosEnOrden([
      { id: 'd1', etapa: 'despues' as const },
      { id: 'a1', etapa: 'antes' as const },
      { id: 'u1', etapa: 'durante' as const },
      { id: 'a2', etapa: 'antes' as const },
    ]);
    expect(f.map((x) => x.id)).toEqual(['a1', 'a2', 'u1', 'd1']);
  });
});
