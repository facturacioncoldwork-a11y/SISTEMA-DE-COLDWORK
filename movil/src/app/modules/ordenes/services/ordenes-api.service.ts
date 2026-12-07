import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/api.service';
import type { Cliente, Equipo, Mensaje, OrdenTrabajo, Persona } from '../models/ordenes.model';

/** Datos que se envían al guardar una orden (lo que pone el servidor no se manda). */
export type DatosOrden = Omit<OrdenTrabajo, 'id' | 'numero' | 'version' | 'hora'> & { hora: string | null };

/** Llamadas a la API (las mismas que usa la web en Servicios). */
@Injectable({ providedIn: 'root' })
export class OrdenesApi {
  private readonly api = inject(ApiService);

  ordenes() {
    return this.api.get<OrdenTrabajo[]>('/operaciones/ordenes');
  }
  guardarOrden(id: string, datos: DatosOrden, version: number) {
    return this.api.put<{ numero: string; version: number; informeNumero?: string | null }>(`/operaciones/ordenes/${id}`, { datos, version });
  }
  equipos() {
    return this.api.get<Equipo[]>('/operaciones/equipos');
  }
  /** Clientes y proveedores (cualquier miembro puede verlos); se filtran los clientes. */
  clientes() {
    return this.api.get<(Cliente & { esCliente: boolean })[]>('/finanzas/terceros');
  }
  directorio() {
    return this.api.get<Persona[]>('/operaciones/directorio');
  }
  mensajes(id: string) {
    return this.api.get<Mensaje[]>(`/operaciones/ordenes/${id}/mensajes`);
  }
  enviarMensaje(id: string, texto: string) {
    return this.api.post<Mensaje>(`/operaciones/ordenes/${id}/mensajes`, { texto });
  }
}
