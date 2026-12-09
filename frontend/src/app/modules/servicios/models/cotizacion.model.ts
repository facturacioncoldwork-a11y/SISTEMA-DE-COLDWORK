/** Cotizaciones (propuesta técnico-económica) con el formato de COLD WORK. */

/** PROY: proyecto · SERV: servicio · VENTA: venta de productos (stock o reventa). */
export type SerieCotizacion = 'PROY' | 'SERV' | 'VENTA';

export const NOMBRE_SERIE: Record<SerieCotizacion, string> = { PROY: 'Proyecto', SERV: 'Servicio', VENTA: 'Venta de productos' };
export type EstadoCotizacion = 'borrador' | 'enviada' | 'aprobada' | 'rechazada';
export type MonedaCot = 'USD' | 'PEN';

export interface LineaCot {
  id: string;
  descripcion: string;
  unidad: string;
  cantidad: number;
  precio: number;
  /** Costo unitario interno (no sale en el PDF): sirve para ver el margen. */
  costo?: number | null;
  /** 'texto': solo descripción ("Incluye:", "Compresor Bitzer"…), sin cantidad ni precio. */
  tipo?: 'item' | 'texto';
  negrita?: boolean;
  /** Sangría en el PDF (0, 1 o 2 niveles). */
  sangria?: number;
}

/**
 * Grupo de la hoja de DETALLE de un área (1.0 Equipos de frío, 2.0 Componentes, 3.0 Montaje…).
 * En el RESUMEN sale desglosado (sus partidas con precio) o resumido en una sola línea GLB
 * con el subtotal del grupo.
 */
export interface GrupoCot {
  id: string;
  titulo: string;
  resumir: boolean;
  lineas: LineaCot[];
}

export interface SeccionCot {
  id: string;
  titulo: string;
  /** Sin grupos: las líneas van directo al resumen (cotización simple). */
  lineas: LineaCot[];
  /** Con grupos: el área tiene su hoja de detalle y el resumen se arma solo. */
  grupos?: GrupoCot[];
  /** "Proyecto" de la hoja de detalle (ej. Cámara de producto terminado, temperatura -1 °C). */
  detalle?: string;
}

/** Hito de pago: "1.er adelanto con la orden: 40 %". */
export interface HitoCot {
  id: string;
  descripcion: string;
  porcentaje: number;
}

export interface Cotizacion {
  id: string;
  serie: SerieCotizacion;
  numero: string;
  clienteId: string;
  atencion: string;
  celular: string;
  proyecto: string;
  ubicacion: string;
  fecha: string;
  validezDias: number;
  moneda: MonedaCot;
  secciones: SeccionCot[];
  tiempoEntrega: string;
  hitos: HitoCot[];
  notas: string;
  /** Detracción que aplica (la confirma el contador: 12 % servicios, 4 % construcción). */
  detraccion: number;
  estado: EstadoCotizacion;
  expedienteId?: string;
  motivoRechazo?: string;
  /** Correo para recibir la orden en ESTA cotización; vacío = el de Configuración. */
  enviarOrdenA?: string;
  /** Versión en la base (evita que dos personas se pisen los cambios). */
  version?: number;
  /** Quién la creó (lo pone el servidor): el vendedor solo cambia las suyas. */
  creadoPor?: string;
}

export type EstadoHito = 'pendiente' | 'facturado' | 'cobrado';

/** Hito ya con monto, dentro del servicio (expediente). */
export interface HitoPago extends HitoCot {
  monto: number;
  estado: EstadoHito;
  factura?: string;
  /** Comprobante de venta registrado en Finanzas · Ventas (vínculo real). */
  comprobanteId?: string;
}
