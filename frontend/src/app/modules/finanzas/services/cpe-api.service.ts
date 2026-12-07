import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';
import type { Afectacion } from '../utils/cpe';

/** Comprobantes de pago electrónicos: factura, boleta y notas, enviados directo a SUNAT. */

export type TipoCpe = '01' | '03' | '07' | '08';
export type EstadoCpe = 'borrador' | 'aceptada' | 'observada' | 'rechazada' | 'error' | 'baja_pendiente' | 'anulada';

export interface ItemCpe {
  descripcion: string;
  codigo?: string;
  unidad: string;
  cantidad: number;
  valorUnitario: number;
  afectacion: Afectacion;
  precioUnitario?: number;
  valorVenta?: number;
  igv?: number;
}

export interface Cuota {
  monto: number;
  fecha: string;
}

export interface DatosCpe {
  tipo: TipoCpe;
  terceroId: string;
  moneda: 'PEN' | 'USD';
  tipoCambio?: number;
  items: ItemCpe[];
  formaPago?: 'contado' | 'credito';
  cuotas?: Cuota[];
  detraccion?: { codigo: string; porcentaje: number };
  referenciaId?: string;
  motivoCodigo?: string;
  motivoTexto?: string;
  observaciones?: string;
  cuentaContable?: string;
}

export interface BajaCpe {
  id: string;
  tipo: 'RA' | 'RC';
  fecha: string;
  correlativo: number;
  motivo: string;
  estado: 'preparada' | 'pendiente' | 'aceptada' | 'rechazada' | 'error';
  ticket: string;
  sunatCodigo: string;
  sunatMensaje: string;
  creadoNombre: string;
  creadoEn: string;
}

export interface Cpe {
  id: string;
  tipo: TipoCpe;
  serie: string;
  numero: number | null;
  fechaEmision: string | null;
  horaEmision: string;
  fechaVencimiento: string | null;
  moneda: 'PEN' | 'USD';
  tipoCambio: number | null;
  terceroId: string;
  cliente: { tipoDoc: string; numero: string; nombre: string; direccion?: string };
  items: Required<ItemCpe>[];
  totalGravada: number;
  totalExonerada: number;
  totalInafecta: number;
  igv: number;
  total: number;
  formaPago: 'contado' | 'credito';
  cuotas: Cuota[];
  detraccion: { codigo?: string; porcentaje?: number; monto?: number; cuenta?: string };
  referenciaId: string | null;
  motivoCodigo: string;
  motivoTexto: string;
  observaciones: string;
  cuentaContable: string;
  estado: EstadoCpe;
  hash: string;
  sunatCodigo: string;
  sunatMensaje: string;
  enviadoEn: string | null;
  ventaId: string | null;
  ventaError: string;
  bajaMotivo: string;
  creadoNombre: string;
  creadoEn: string;
  bajas?: BajaCpe[];
}

export const TIPOS_CPE: Record<TipoCpe, { nombre: string; corto: string }> = {
  '01': { nombre: 'Factura electrónica', corto: 'Factura' },
  '03': { nombre: 'Boleta de venta electrónica', corto: 'Boleta' },
  '07': { nombre: 'Nota de crédito electrónica', corto: 'Nota de crédito' },
  '08': { nombre: 'Nota de débito electrónica', corto: 'Nota de débito' },
};

export const ESTADOS_CPE: Record<EstadoCpe, { nombre: string; clase: string }> = {
  borrador: { nombre: 'Borrador', clase: 'sin-punto' },
  aceptada: { nombre: 'Aceptada', clase: 'ok' },
  observada: { nombre: 'Aceptada con observaciones', clase: 'ok' },
  rechazada: { nombre: 'Rechazada', clase: 'agotado' },
  error: { nombre: 'No enviada', clase: 'bajo' },
  baja_pendiente: { nombre: 'Baja en SUNAT', clase: 'bajo' },
  anulada: { nombre: 'De baja', clase: 'sin-punto' },
};

/** Catálogo 07: afectación al IGV (operaciones onerosas). */
export const AFECTACIONES: Record<Afectacion, string> = {
  '10': 'Gravado',
  '20': 'Exonerado',
  '30': 'Inafecto',
};

/** Catálogo 09: motivos de la nota de crédito. */
export const MOTIVOS_NC: Record<string, string> = {
  '01': 'Anulación de la operación',
  '02': 'Anulación por error en el RUC',
  '03': 'Corrección por error en la descripción',
  '04': 'Descuento global',
  '05': 'Descuento por ítem',
  '06': 'Devolución total',
  '07': 'Devolución por ítem',
  '09': 'Disminución en el valor',
};

/** Catálogo 10: motivos de la nota de débito. */
export const MOTIVOS_ND: Record<string, string> = {
  '01': 'Intereses por mora',
  '02': 'Aumento en el valor',
  '03': 'Penalidades u otros conceptos',
};

/** Catálogo 54: bienes y servicios sujetos a detracción (los de una empresa de servicios). */
export const DETRACCIONES_CPE: { codigo: string; porcentaje: number; nombre: string }[] = [
  { codigo: '020', porcentaje: 12, nombre: 'Mantenimiento y reparación de bienes muebles' },
  { codigo: '022', porcentaje: 12, nombre: 'Otros servicios empresariales' },
  { codigo: '037', porcentaje: 12, nombre: 'Demás servicios gravados con el IGV' },
  { codigo: '012', porcentaje: 12, nombre: 'Intermediación laboral y tercerización' },
  { codigo: '019', porcentaje: 10, nombre: 'Arrendamiento de bienes muebles' },
  { codigo: '030', porcentaje: 4, nombre: 'Contratos de construcción' },
];

/** Catálogo 03: unidades de medida. */
export const UNIDADES_CPE: Record<string, string> = {
  ZZ: 'Servicio',
  NIU: 'Unidad',
  HUR: 'Hora',
  DAY: 'Día',
  MON: 'Mes',
  KGM: 'Kilogramo',
  MTR: 'Metro',
  MTK: 'Metro cuadrado',
  MTQ: 'Metro cúbico',
  LTR: 'Litro',
  GLL: 'Galón',
  CY: 'Cilindro (balón)',
  SET: 'Juego',
  KT: 'Kit',
  BX: 'Caja',
  PK: 'Paquete',
  PR: 'Par',
  C62: 'Pieza',
};

/** Catálogo 06 (como lo guarda la base): tipo de documento del cliente. */
export const DOC_CLIENTE: Record<string, string> = { '6': 'RUC', '1': 'DNI', '4': 'Carné de extranjería', '7': 'Pasaporte', '0': 'Sin documento', '-': 'Sin documento' };

export const numeroCpe = (c: Pick<Cpe, 'serie' | 'numero'>) => (c.numero == null ? `${c.serie}-borrador` : `${c.serie}-${String(c.numero).padStart(8, '0')}`);

@Injectable({ providedIn: 'root' })
export class CpeApi {
  private readonly api = inject(ApiService);

  listar() {
    return this.api.get<Cpe[]>('/comprobantes');
  }
  ver(id: string) {
    return this.api.get<Cpe>(`/comprobantes/${id}`);
  }
  guardar(id: string | null, d: DatosCpe) {
    return id ? this.api.put<{ id: string }>(`/comprobantes/${id}`, d) : this.api.post<{ id: string }>('/comprobantes', d);
  }
  eliminar(id: string) {
    return this.api.delete<void>(`/comprobantes/${id}`);
  }
  emitir(id: string) {
    return this.api.post<Cpe>(`/comprobantes/${id}/emitir`, {});
  }
  registrarVenta(id: string) {
    return this.api.post<Cpe>(`/comprobantes/${id}/registrar-venta`, {});
  }
  darDeBaja(id: string, motivo: string) {
    return this.api.post<Cpe>(`/comprobantes/${id}/baja`, { motivo });
  }
  consultarBaja(id: string) {
    return this.api.post<Cpe>(`/comprobantes/${id}/consultar-baja`, {});
  }
  archivo(id: string, tipo: 'xml' | 'cdr') {
    return this.api.get<{ nombre: string; contenido: string }>(`/comprobantes/${id}/${tipo}`);
  }
  probarBeta() {
    return this.api.post<{ ok: boolean; mensaje: string }>('/comprobantes/probar-beta', {});
  }
}
