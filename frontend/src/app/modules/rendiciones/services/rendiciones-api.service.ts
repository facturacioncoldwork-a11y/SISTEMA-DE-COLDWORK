import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';

export type EstadoRendicion = 'abierta' | 'enviada' | 'observada' | 'aprobada' | 'liquidada';
export type Categoria = 'alimentacion' | 'alojamiento' | 'transporte' | 'movilidad' | 'otros';
export type TipoDoc = '01' | '03' | '12' | 'DJ';

export interface Entrega {
  id: string;
  numero: string;
  trabajadorId: string;
  trabajadorDni: string;
  motivo: string;
  destino: string;
  desde: string;
  hasta: string;
  moneda: 'PEN' | 'USD';
  tipoCambio: number | null;
  entregado: number;
  gastado: number;
  /** Positivo: el trabajador devuelve. Negativo: se le reembolsa. */
  saldo: number;
  nGastos: number;
  nObservados: number;
  estado: EstadoRendicion;
  comentario: string;
  asientoId: string | null;
  creadoEn: string;
}

export interface Gasto {
  id: string;
  fecha: string;
  categoria: Categoria;
  tipoDoc: TipoDoc;
  ruc: string;
  proveedor: string;
  serieNumero: string;
  descripcion: string;
  total: number;
  igv: number;
  foto: string | null;
  estado: 'pendiente' | 'aceptado' | 'observado';
  observacion: string;
  destino: string;
  dpto: string;
  proyecto: string;
}

export interface NuevoGasto {
  fecha: string;
  categoria: Categoria;
  tipoDoc: TipoDoc;
  ruc?: string;
  proveedor?: string;
  serieNumero?: string;
  descripcion: string;
  total: number;
  foto?: string;
  destino?: string;
  dpto?: string;
  proyecto?: string;
}

export interface NuevaEntrega {
  trabajadorId: string;
  trabajadorDni?: string;
  motivo: string;
  destino?: string;
  desde: string;
  hasta: string;
  moneda: 'PEN' | 'USD';
  tipoCambio?: number;
  monto: number;
  cuentaId?: string;
  fecha?: string;
  medio?: string;
}

export const CATEGORIAS: Record<Categoria, { nombre: string; cuenta: string; icono: string }> = {
  alimentacion: { nombre: 'Alimentación', cuenta: '6314', icono: 'pi pi-shopping-bag' },
  alojamiento: { nombre: 'Alojamiento', cuenta: '6313', icono: 'pi pi-home' },
  transporte: { nombre: 'Pasajes y transporte', cuenta: '6311', icono: 'pi pi-car' },
  movilidad: { nombre: 'Movilidad local', cuenta: '6311', icono: 'pi pi-map-marker' },
  otros: { nombre: 'Otros gastos de viaje', cuenta: '6315', icono: 'pi pi-ellipsis-h' },
};

export const TIPOS_DOC: Record<TipoDoc, string> = {
  '01': 'Factura',
  '03': 'Boleta',
  '12': 'Ticket',
  DJ: 'Sin comprobante (declaración jurada / planilla de movilidad)',
};

export const ESTADOS: Record<EstadoRendicion, { nombre: string; clase: string }> = {
  abierta: { nombre: 'Abierta', clase: 'sin-punto' },
  enviada: { nombre: 'Por revisar', clase: 'bajo' },
  observada: { nombre: 'Observada', clase: 'agotado' },
  aprobada: { nombre: 'Aprobada', clase: 'ok' },
  liquidada: { nombre: 'Liquidada', clase: 'ok' },
};

/** Llamadas a /api/v1/rendiciones. */
@Injectable({ providedIn: 'root' })
export class RendicionesApi {
  private readonly api = inject(ApiService);

  listar(vista: 'mias' | 'todas') {
    return this.api.get<Entrega[]>(`/rendiciones?vista=${vista}`);
  }
  detalle(id: string) {
    return this.api.get<(Entrega & { gastos: Gasto[] }) | null>(`/rendiciones/${id}`);
  }
  crear(d: NuevaEntrega) {
    return this.api.post<{ id: string; numero: number }>('/rendiciones', d);
  }
  agregarGasto(id: string, g: NuevoGasto) {
    return this.api.post<{ id: string }>(`/rendiciones/${id}/gastos`, g);
  }
  quitarGasto(gastoId: string) {
    return this.api.delete<void>(`/rendiciones/gastos/${gastoId}`);
  }
  enviar(id: string) {
    return this.api.post<void>(`/rendiciones/${id}/enviar`, {});
  }
  revisarGasto(gastoId: string, estado: 'aceptado' | 'observado', observacion?: string) {
    return this.api.post<void>(`/rendiciones/gastos/${gastoId}/revisar`, { estado, observacion });
  }
  observar(id: string, comentario: string) {
    return this.api.post<void>(`/rendiciones/${id}/observar`, { comentario });
  }
  aprobar(id: string, fecha?: string) {
    return this.api.post<{ asientoId: string }>(`/rendiciones/${id}/aprobar`, { fecha });
  }
  guardarDni(id: string, dni: string) {
    return this.api.post<void>(`/rendiciones/${id}/dni`, { dni });
  }
  liquidar(id: string, d: { cuentaId?: string; fecha?: string; medio?: string }) {
    return this.api.post<void>(`/rendiciones/${id}/liquidar`, d);
  }
}

/** Asiento que se generará al aprobar (vista previa; el que vale es el de la base). */
export function asientoRendicion(gastos: Pick<Gasto, 'categoria' | 'total' | 'igv'>[], factor = 1) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const porCuenta = new Map<string, { cuenta: string; nombre: string; debe: number }>();
  for (const g of gastos) {
    const c = CATEGORIAS[g.categoria];
    const nombre = c.cuenta === '6311' ? 'Transporte y movilidad' : c.nombre;
    const fila = porCuenta.get(c.cuenta) ?? { cuenta: c.cuenta, nombre, debe: 0 };
    fila.debe += (g.total - g.igv) * factor;
    porCuenta.set(c.cuenta, fila);
  }
  const lineas = [...porCuenta.values()].map((l) => ({ ...l, debe: r2(l.debe), haber: 0 }));
  const igv = r2(gastos.reduce((s, g) => s + g.igv, 0) * factor);
  if (igv > 0) lineas.push({ cuenta: '40111', nombre: 'IGV de facturas', debe: igv, haber: 0 });
  const total = r2(lineas.reduce((s, l) => s + l.debe, 0));
  lineas.push({ cuenta: '1413', nombre: 'Entregas a rendir cuenta', debe: 0, haber: total });
  return lineas;
}
