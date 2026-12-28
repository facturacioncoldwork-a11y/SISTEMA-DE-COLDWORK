import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';

/** Conexión de IA de la empresa y utilidades (escanear placa, ordenar texto). La clave se guarda cifrada en el servidor. */

export interface EstadoIa {
  configurado: boolean;
  proveedor?: string;
  modelo?: string;
  url?: string | null;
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

/** Campos del informe que el asistente puede reescribir o reorganizar. */
export interface CambiosInforme {
  diagnostico?: string;
  trabajos?: string;
  recomendaciones?: string;
  areas?: { nombre: string; detalle: string }[];
  cuadros?: { titulo: string; columnas: string[]; filas: string[][] }[];
}

/** Respuesta del asistente conversacional del informe. */
export interface RespuestaAsistente {
  cambios: CambiosInforme;
  mensaje: string;
  /** Preferencia que la IA aprendió en esta interacción (vacío si no aprendió nada). */
  aprendido: string;
}

/** Lo que la IA extrae de un reporte de instrumento (Testo): un cuadro y, si reconoce, mediciones. */
export interface LecturaTesto {
  cuadros: { titulo: string; columnas: string[]; filas: string[][] }[];
  mediciones: { clave: string; valor: number | null }[];
}

/** Preferencia de estilo que la IA recuerda (empresa o técnico). */
export interface Preferencia {
  id: string;
  empresa_id: string;
  tecnico_id: string | null;
  texto: string;
  origen: string;
  creado_en: string;
}

@Injectable({ providedIn: 'root' })
export class IaApi {
  private readonly api = inject(ApiService);

  conexion() {
    return this.api.get<EstadoIa>('/ia/conexion');
  }
  guardarConexion(d: { apiKey: string; proveedor?: string; modelo?: string; url?: string }) {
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

  /** Asistente conversacional: aplica una instrucción al informe respetando las preferencias aprendidas. */
  asistenteInforme(informe: unknown, instruccion: string) {
    return this.api.post<RespuestaAsistente>('/ia/asistente-informe', { informe: JSON.stringify(informe), instruccion });
  }

  /** Preferencias de estilo que la IA recuerda (de la empresa y del técnico actual). */
  preferencias() {
    return this.api.get<Preferencia[]>('/ia/preferencias');
  }
  agregarPreferencia(texto: string, ambito: 'empresa' | 'tecnico' = 'tecnico') {
    return this.api.post<Preferencia[]>('/ia/preferencias', { texto, ambito });
  }
  quitarPreferencia(id: string) {
    return this.api.delete<void>(`/ia/preferencias/${id}`);
  }

  /** Lee un reporte de instrumento (Testo), PDF o imagen en base64, y extrae un cuadro y mediciones. */
  leerTesto(archivoBase64: string, mimeType: string) {
    return this.api.post<LecturaTesto>('/ia/leer-testo', { archivo: archivoBase64, mimeType });
  }
}
