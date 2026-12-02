import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';

export type TipoTransferencia = 'propia' | 'terceros' | 'interbancaria' | 'exterior';
export type EstadoTransferencia = 'pendiente' | 'aprobada' | 'ejecutada' | 'rechazada';

export interface Destinatario {
  id?: string;
  terceroId?: string | null;
  nombre: string;
  documento?: string;
  banco: string;
  numero?: string;
  cci?: string;
  swift?: string;
  moneda: 'PEN' | 'USD';
  activo?: boolean;
}

export interface Firma {
  usuarioId: string;
  nombre: string;
  fecha: string;
}

export interface Transferencia {
  id: string;
  numero: string;
  tipo: TipoTransferencia;
  cuentaOrigenId: string;
  cuentaDestinoId: string | null;
  destinatario: Partial<Destinatario>;
  moneda: 'PEN' | 'USD';
  monto: number;
  comision: number;
  comprobanteId: string | null;
  contrapartida: string | null;
  concepto: string;
  firmasRequeridas: number;
  firmas: Firma[];
  estado: EstadoTransferencia;
  motivoRechazo: string;
  referenciaBanco: string;
  fechaEjecucion: string | null;
  solicitadoPor: string | null;
  solicitadoNombre: string;
  creadoEn: string;
}

export interface NuevaTransferencia {
  tipo: TipoTransferencia;
  cuentaOrigenId: string;
  cuentaDestinoId?: string;
  destinatario?: Destinatario;
  monto: number;
  comision?: number;
  comprobanteId?: string;
  contrapartida?: string;
  concepto: string;
}

export const TIPOS: Record<TipoTransferencia, string> = {
  propia: 'Propias',
  terceros: 'Terceros',
  interbancaria: 'Interbancarias',
  exterior: 'Al exterior',
};

export const ESTADOS_TRF: Record<EstadoTransferencia, { nombre: string; clase: string }> = {
  pendiente: { nombre: 'Por autorizar', clase: 'bajo' },
  aprobada: { nombre: 'Autorizada', clase: 'sin-punto' },
  ejecutada: { nombre: 'Ejecutada', clase: 'ok' },
  rechazada: { nombre: 'Rechazada', clase: 'agotado' },
};

/** Llamadas a /api/v1/transferencias. */
@Injectable({ providedIn: 'root' })
export class TransferenciasApi {
  private readonly api = inject(ApiService);

  listar() {
    return this.api.get<Transferencia[]>('/transferencias');
  }
  destinatarios() {
    return this.api.get<Destinatario[]>('/transferencias/destinatarios');
  }
  guardarDestinatario(d: Destinatario) {
    const { id, ...datos } = d;
    return id ? this.api.put<{ id: string }>(`/transferencias/destinatarios/${id}`, datos) : this.api.post<{ id: string }>('/transferencias/destinatarios', datos);
  }
  solicitar(d: NuevaTransferencia) {
    return this.api.post<{ id: string; numero: number }>('/transferencias', d);
  }
  firmar(id: string) {
    return this.api.post<{ estado: EstadoTransferencia }>(`/transferencias/${id}/firmar`, {});
  }
  rechazar(id: string, motivo: string) {
    return this.api.post<void>(`/transferencias/${id}/rechazar`, { motivo });
  }
  ejecutar(id: string, d: { referencia: string; fecha?: string; tipoCambio?: number }) {
    return this.api.post<void>(`/transferencias/${id}/ejecutar`, d);
  }
  firmas() {
    return this.api.get<{ firmas: number; montoDosFirmas: number }>('/transferencias/firmas');
  }
  guardarFirmas(firmas: number, montoDosFirmas: number) {
    return this.api.put<void>('/transferencias/firmas', { firmas, montoDosFirmas });
  }
}
