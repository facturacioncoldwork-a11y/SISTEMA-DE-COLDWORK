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

/** Lo que la IA saca de la(s) foto(s) del avance, en el formato del informe. */
export interface AvanceIa {
  areas: { nombre: string; detalle: string }[];
  cuadros: { titulo: string; columnas: string[]; filas: string[][] }[];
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
  /** Corrige ortografía y mejora la redacción del texto, sin cambiar los datos técnicos. */
  redactar(texto: string) {
    return this.api.post<{ texto: string }>('/ia/redactar', { texto });
  }
  /** Lee la(s) foto(s) del avance y devuelve áreas y cuadros para el informe. Imágenes en base64. */
  leerAvance(imagenes: string[], nota: string, mimeType = 'image/jpeg') {
    return this.api.post<AvanceIa>('/ia/informe-foto', { imagenes, nota, mimeType });
  }
}
