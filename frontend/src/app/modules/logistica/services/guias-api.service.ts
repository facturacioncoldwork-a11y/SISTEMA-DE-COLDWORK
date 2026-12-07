import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';

/** Guías de remisión electrónicas (remitente) y conexión con SUNAT. */

export type EstadoGuia = 'borrador' | 'pendiente' | 'aceptada' | 'rechazada' | 'anulada';

export interface DocIdentidad {
  tipoDoc: string;
  numero: string;
  nombre: string;
}
export interface Direccion {
  ubigeo: string;
  direccion: string;
  establecimiento?: string;
}
export interface ItemGuia {
  descripcion: string;
  cantidad: number;
  unidad: string;
  codigo?: string;
}
export interface Conductor {
  tipoDoc: string;
  numero: string;
  nombres: string;
  apellidos: string;
  licencia: string;
}

export interface DatosGuia {
  serie: string;
  fechaTraslado: string;
  motivo: string;
  motivoDetalle?: string;
  modalidad: '01' | '02';
  vehiculoM1l: boolean;
  peso: number;
  unidadPeso: 'KGM' | 'TNE';
  bultos?: number | null;
  destinatario: DocIdentidad;
  partida: Direccion;
  llegada: Direccion;
  transportista?: { ruc: string; nombre: string; mtc?: string };
  vehiculo?: { placa: string };
  conductor?: Conductor;
  items: ItemGuia[];
  documentoRel?: { tipo: string; numero: string; emisorRuc?: string };
  observaciones?: string;
}

export interface Guia extends Omit<DatosGuia, 'transportista' | 'vehiculo' | 'conductor' | 'documentoRel'> {
  id: string;
  numero: number;
  fechaEmision: string | null;
  transportista: Partial<{ ruc: string; nombre: string; mtc: string }>;
  vehiculo: Partial<{ placa: string }>;
  conductor: Partial<Conductor>;
  documentoRel: Partial<{ tipo: string; numero: string; emisorRuc: string }>;
  estado: EstadoGuia;
  ticket: string;
  hash: string;
  sunatCodigo: string;
  sunatMensaje: string;
  sunatEnlace: string;
  enviadoEn: string | null;
  motivoAnulacion: string;
  creadoNombre: string;
  creadoEn: string;
}

export interface EstadoConexion {
  configurado: boolean;
  clientId?: string;
  usuarioSol?: string;
  certTitular?: string;
  certRuc?: string;
  certVence?: string | null;
  serie?: string;
  serieFactura?: string;
  serieBoleta?: string;
  /** true si tiene client_id: puede emitir guías (las facturas solo usan el usuario SOL). */
  guias?: boolean;
  partidaUbigeo?: string;
  partidaDireccion?: string;
  probadoEn?: string | null;
  probadoOk?: boolean | null;
  probadoMensaje?: string;
  actualizadoEn?: string;
}

export interface DatosConexion {
  clientId?: string;
  clientSecret?: string;
  usuarioSol: string;
  claveSol?: string;
  certificado?: string;
  certificadoClave?: string;
  serie: string;
  serieFactura?: string;
  serieBoleta?: string;
  partidaUbigeo?: string;
  partidaDireccion?: string;
}

/** Catálogo 20: motivos de traslado (los de uso común en una empresa de servicios). */
export const MOTIVOS: Record<string, string> = {
  '01': 'Venta',
  '14': 'Venta sujeta a confirmación del comprador',
  '03': 'Venta con entrega a terceros',
  '02': 'Compra',
  '04': 'Traslado entre establecimientos de la misma empresa',
  '05': 'Consignación',
  '06': 'Devolución',
  '07': 'Recojo de bienes transformados',
  '17': 'Traslado de bienes para transformación',
  '13': 'Otros',
};

/** Catálogo 18: modalidad de traslado. */
export const MODALIDADES: Record<'01' | '02', string> = {
  '02': 'Transporte privado (vehículo propio o contratado con conductor)',
  '01': 'Transporte público (empresa de transportes)',
};

/** Catálogo 06: documentos de identidad. */
export const DOCUMENTOS: Record<string, string> = { '6': 'RUC', '1': 'DNI', '4': 'Carné de extranjería', '7': 'Pasaporte', '0': 'Otro' };

/** Catálogo 61: documentos relacionados al traslado. */
export const DOCUMENTOS_REL: Record<string, string> = {
  '01': 'Factura',
  '03': 'Boleta de venta',
  '04': 'Liquidación de compra',
  '09': 'Guía de remisión remitente',
  '31': 'Guía de remisión transportista',
};

/** Catálogo 03: unidades de medida (UN/ECE rec 20). */
export const UNIDADES_SUNAT: Record<string, string> = {
  NIU: 'Unidad',
  KGM: 'Kilogramo',
  TNE: 'Tonelada',
  LBR: 'Libra',
  MTR: 'Metro',
  FOT: 'Pie',
  MTK: 'Metro cuadrado',
  MTQ: 'Metro cúbico',
  LTR: 'Litro',
  GLL: 'Galón',
  CY: 'Cilindro (balón)',
  SET: 'Juego',
  KT: 'Kit',
  BX: 'Caja',
  PK: 'Paquete',
  BG: 'Bolsa',
  PR: 'Par',
  DZN: 'Docena',
  C62: 'Pieza',
};

/** Unidades del almacén → código de SUNAT. */
export function unidadSunat(u: string): string {
  const mapa: Record<string, string> = {
    UND: 'NIU',
    KG: 'KGM',
    LB: 'LBR',
    BAL: 'CY',
    M: 'MTR',
    PIE: 'FOT',
    LT: 'LTR',
    GAL: 'GLL',
    JGO: 'SET',
    KIT: 'KT',
    CAJA: 'BX',
  };
  const t = (u ?? '').toUpperCase().trim();
  return UNIDADES_SUNAT[t] ? t : (mapa[t] ?? 'NIU');
}

export const ESTADOS_GUIA: Record<EstadoGuia, { nombre: string; clase: string }> = {
  borrador: { nombre: 'Borrador', clase: 'sin-punto' },
  pendiente: { nombre: 'En SUNAT', clase: 'bajo' },
  aceptada: { nombre: 'Aceptada', clase: 'ok' },
  rechazada: { nombre: 'Rechazada', clase: 'agotado' },
  anulada: { nombre: 'Anulada', clase: 'sin-punto' },
};

@Injectable({ providedIn: 'root' })
export class GuiasApi {
  private readonly api = inject(ApiService);

  listar() {
    return this.api.get<Guia[]>('/guias');
  }
  ver(id: string) {
    return this.api.get<Guia>(`/guias/${id}`);
  }
  guardar(id: string | null, d: DatosGuia) {
    return id ? this.api.put<{ id: string; serie: string; numero: number }>(`/guias/${id}`, d) : this.api.post<{ id: string; serie: string; numero: number }>('/guias', d);
  }
  eliminar(id: string) {
    return this.api.delete<void>(`/guias/${id}`);
  }
  emitir(id: string) {
    return this.api.post<Guia>(`/guias/${id}/emitir`, {});
  }
  consultar(id: string) {
    return this.api.post<Guia>(`/guias/${id}/consultar`, {});
  }
  anular(id: string, motivo: string) {
    return this.api.post<void>(`/guias/${id}/anular`, { motivo });
  }
  archivo(id: string, tipo: 'xml' | 'cdr') {
    return this.api.get<{ nombre: string; contenido: string }>(`/guias/${id}/${tipo}`);
  }

  conexion() {
    return this.api.get<EstadoConexion>('/sunat/conexion');
  }
  guardarConexion(d: DatosConexion) {
    return this.api.put<EstadoConexion>('/sunat/conexion', d);
  }
  quitarConexion() {
    return this.api.delete<void>('/sunat/conexion');
  }
  probarConexion() {
    return this.api.post<{ ok: boolean; mensaje: string }>('/sunat/conexion/probar', {});
  }
}
