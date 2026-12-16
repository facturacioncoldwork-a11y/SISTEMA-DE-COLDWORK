import { describe, expect, it } from 'vitest';
import { todasLasFilas } from './todas-las-filas.js';

const tabla = (n: number) => {
  const pedidos: [number, number][] = [];
  const leer = (desde: number, hasta: number) => {
    pedidos.push([desde, hasta]);
    // Como Supabase: nunca más de 1000 por consulta
    const data = Array.from({ length: n }, (_, i) => i).slice(desde, Math.min(hasta + 1, desde + 1000));
    return Promise.resolve({ data, error: null });
  };
  return { leer, pedidos };
};

describe('todasLasFilas', () => {
  it('junta más de 1000 filas sin perder ni repetir', async () => {
    const t = tabla(2300);
    const filas = await todasLasFilas<number>(t.leer, 10000);
    expect(filas).toHaveLength(2300);
    expect(new Set(filas).size).toBe(2300);
    expect(t.pedidos).toHaveLength(3);
  });

  it('con pocas filas hace una sola consulta y respeta el máximo', async () => {
    const pocas = tabla(12);
    expect(await todasLasFilas(pocas.leer, 5000)).toHaveLength(12);
    expect(pocas.pedidos).toHaveLength(1);
    expect(await todasLasFilas(tabla(5000).leer, 1500)).toHaveLength(1500);
  });

  it('si una página falla, falla todo (nunca totales a medias)', async () => {
    const falla = () => Promise.resolve({ data: null, error: { code: '42501', message: 'rls' } });
    await expect(todasLasFilas(falla, 5000)).rejects.toThrow();
  });
});
