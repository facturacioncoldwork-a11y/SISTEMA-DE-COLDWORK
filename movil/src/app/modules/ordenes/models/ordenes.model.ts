/**
 * Órdenes de trabajo (OT) e informe técnico de campo.
 * Mismos nombres que la API (/api/v1/operaciones) y que el módulo Servicios de la web.
 */
export type TipoServicio = 'preventivo' | 'correctivo' | 'instalacion' | 'emergencia' | 'inspeccion';
export type Prioridad = 'baja' | 'media' | 'alta' | 'urgente';
export type EstadoOrden = 'programada' | 'en_curso' | 'por_firmar' | 'cerrada';

export interface Medicion {
  clave: string;
  valor: number | null;
}

export interface RepuestoUsado {
  descripcion: string;
  cantidad: number;
  unidad: string;
}

export interface Foto {
  id: string;
  etapa: 'antes' | 'durante' | 'despues';
  /** Ruta en el bucket privado: <empresa>/<orden>/<uuid>.jpg */
  url: string;
  nota: string;
}

export interface Informe {
  /** Análisis de Trabajo Seguro (Ley 29783). */
  ats: Record<string, boolean>;
  mediciones: Medicion[];
  diagnostico: string;
  trabajos: string;
  repuestos: RepuestoUsado[];
  gasCargadoKg: number | null;
  gasRecuperadoKg: number | null;
  fotos: Foto[];
  recomendaciones: string;
  equipoOperativo: boolean | null;
  /** Hora local de Lima, "AAAA-MM-DDTHH:MM". */
  inicio?: string;
  fin?: string;
  firmaCliente?: string;
  firmaNombre?: string;
  firmaDni?: string;
}

export interface OrdenTrabajo {
  id: string;
  numero: string;
  clienteId: string;
  equipoId: string;
  expedienteId?: string;
  tipo: TipoServicio;
  prioridad: Prioridad;
  /** Ids (usuario) de los técnicos asignados. */
  tecnicos: string[];
  fecha: string;
  hora: string;
  descripcion: string;
  estado: EstadoOrden;
  informe: Informe;
  /** N.° de informe del año (0016-2026). Lo pone el servidor al cerrar; nunca se envía. */
  informeNumero?: string;
  version: number;
}

export interface Equipo {
  id: string;
  clienteId: string;
  codigo: string;
  tipo: string;
  marca: string;
  modelo: string;
  serie: string;
  refrigerante: string;
  capacidad: string;
  ubicacion: string;
}

/** Cliente (Finanzas · Clientes y proveedores): solo lo que el técnico necesita en campo. */
export interface Cliente {
  id: string;
  razonSocial: string;
  numeroDocumento: string;
  contacto?: string;
  telefono?: string;
  direccion?: string;
}

/** Compañero de la empresa (directorio: nombre y áreas, sin correos). */
export interface Persona {
  usuarioId: string;
  nombre: string;
}

export interface Mensaje {
  autorId: string;
  autor: string;
  texto: string;
  hora: string;
}
