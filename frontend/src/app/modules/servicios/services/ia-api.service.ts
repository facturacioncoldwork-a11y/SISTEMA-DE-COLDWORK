import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';

/** Conexión de IA de la empresa y utilidades (escanear placa, ordenar texto). La clave se guarda cifrada en el servidor. */

export interface EstadoIa {
  configurado: boolean;
  proveedor?: string;
  modelo?: string;
  actualizadoEn?: string;
}

export interface PlacaOcr {
  marca: string;
  modelo: string;
  serie: string;
  voltaje: string;
  refrigerante: string;
  capacidad: string;
  tipo: string;
}

@Injectable({ providedIn: 'root' })
export class IaApi {
  private readonly api = inject(ApiService);

  conexion() {
    return this.api.get<EstadoIa>('/ia/conexion');
  }
  guardarConexion(d: { apiKey: string; proveedor?: string; modelo?: string }) {
    return this.api.put<EstadoIa>('/ia/conexion', d);
  }
  quitarConexion() {
    return this.api.delete<void>('/ia/conexion');
  }
  /** Lee la placa del equipo. `imagen` en base64 (sin encabezado data:). */
  ocrPlaca(imagen: string, mimeType: string) {
    return this.api.post<PlacaOcr>('/ia/ocr-placa', { imagen, mimeType });
  }
  ordenarTexto(texto: string) {
    return this.api.post<{ texto: string }>('/ia/ordenar-texto', { texto });
  }
}
