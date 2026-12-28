import { describe, expect, it, vi } from 'vitest';
import type { EmpresaActual, UsuarioActual } from '../../../common/index.js';
import type { AvisosLeidosRepository } from '../repositories/index.js';
import { AvisosLeidosService } from './avisos-leidos.service.js';

const u = { id: 'u1', token: 't' } as UsuarioActual;
const e = { id: 'e1' } as EmpresaActual;

function crear() {
  const repo = { listar: vi.fn(), marcar: vi.fn(), desmarcar: vi.fn() };
  return {
    repo,
    servicio: new AvisosLeidosService(
      repo as unknown as AvisosLeidosRepository,
    ),
  };
}

describe('avisos leídos', () => {
  it('marca sin repetir, a nombre de quien inició sesión', async () => {
    const { repo, servicio } = crear();
    await servicio.marcar(u, e, { avisos: ['a', 'b', 'a'], leido: true });
    expect(repo.marcar).toHaveBeenCalledWith('t', 'e1', 'u1', ['a', 'b']);
    expect(repo.desmarcar).not.toHaveBeenCalled();
  });

  it('devuelve un aviso a sin leer', async () => {
    const { repo, servicio } = crear();
    await servicio.marcar(u, e, { avisos: ['a'], leido: false });
    expect(repo.desmarcar).toHaveBeenCalledWith('t', 'e1', 'u1', ['a']);
    expect(repo.marcar).not.toHaveBeenCalled();
  });
});
