import { Injectable } from '@nestjs/common';
import type { EmpresaActual, UsuarioActual } from '../../../common/index.js';
import type { MarcarAvisosDto } from '../dto/index.js';
import { AvisosLeidosRepository } from '../repositories/index.js';

/** Avisos de la campana que cada persona ya leyó. */
@Injectable()
export class AvisosLeidosService {
  constructor(private readonly repo: AvisosLeidosRepository) {}

  listar(u: UsuarioActual, e: EmpresaActual): Promise<string[]> {
    return this.repo.listar(u.token, e.id, u.id);
  }

  async marcar(
    u: UsuarioActual,
    e: EmpresaActual,
    dto: MarcarAvisosDto,
  ): Promise<void> {
    const avisos = [...new Set(dto.avisos)];
    if (dto.leido) await this.repo.marcar(u.token, e.id, u.id, avisos);
    else await this.repo.desmarcar(u.token, e.id, u.id, avisos);
  }
}
