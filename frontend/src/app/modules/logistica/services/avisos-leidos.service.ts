import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';

/** Máximo de avisos que la API acepta por pedido. */
const POR_PEDIDO = 300;

/** /api/v1/logistica/avisos-leidos: los avisos de la campana que esta persona ya leyó. */
@Injectable({ providedIn: 'root' })
export class AvisosLeidosService {
  private readonly api = inject(ApiService);

  listar(): Promise<string[]> {
    return this.api.get('/logistica/avisos-leidos');
  }
  async marcar(avisos: string[], leido: boolean): Promise<void> {
    for (let i = 0; i < avisos.length; i += POR_PEDIDO) {
      await this.api.put('/logistica/avisos-leidos', { avisos: avisos.slice(i, i + POR_PEDIDO), leido });
    }
  }
}
