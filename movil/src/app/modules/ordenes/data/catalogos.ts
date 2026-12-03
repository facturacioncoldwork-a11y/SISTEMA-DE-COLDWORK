import type { EstadoOrden, Prioridad, TipoServicio } from '../models/ordenes.model';

/** Catálogos del área técnica: los MISMOS de la web (Servicios) para que el informe salga igual. */

export const TIPOS_SERVICIO: Record<TipoServicio, string> = {
  preventivo: 'Mantenimiento preventivo',
  correctivo: 'Mantenimiento correctivo',
  instalacion: 'Instalación',
  emergencia: 'Emergencia',
  inspeccion: 'Inspección / diagnóstico',
};

export const PRIORIDADES: Record<Prioridad, { nombre: string; color: string }> = {
  baja: { nombre: 'Baja', color: 'medium' },
  media: { nombre: 'Media', color: 'primary' },
  alta: { nombre: 'Alta', color: 'warning' },
  urgente: { nombre: 'Urgente', color: 'danger' },
};

export const ESTADOS_ORDEN: Record<EstadoOrden, { nombre: string; color: string }> = {
  programada: { nombre: 'Programada', color: 'medium' },
  en_curso: { nombre: 'En curso', color: 'warning' },
  por_firmar: { nombre: 'Por firmar', color: 'tertiary' },
  cerrada: { nombre: 'Cerrada', color: 'success' },
};

/** Análisis de Trabajo Seguro (Ley 29783, DS 005-2012-TR; SCTR por Ley 26790). */
export const ATS = [
  { clave: 'epp', texto: 'Uso EPP completo (lentes, guantes, zapatos de seguridad, casco)' },
  { clave: 'sctr', texto: 'SCTR vigente (salud y pensión)' },
  { clave: 'loto', texto: 'Equipo desenergizado con bloqueo y etiquetado (LOTO)' },
  { clave: 'area', texto: 'Área señalizada y sin personas ajenas' },
  { clave: 'herramientas', texto: 'Herramientas y manómetros en buen estado' },
  { clave: 'altura', texto: 'Si hay trabajo en altura: arnés y línea de vida' },
  { clave: 'gas', texto: 'Ventilación y extintor cerca al manipular refrigerante' },
];

export const MEDICIONES = [
  { clave: 'presionAlta', nombre: 'Presión de alta (descarga)', unidad: 'psi' },
  { clave: 'presionBaja', nombre: 'Presión de baja (succión)', unidad: 'psi' },
  { clave: 'tempCamara', nombre: 'Temperatura de cámara', unidad: '°C' },
  { clave: 'tempAmbiente', nombre: 'Temperatura ambiente', unidad: '°C' },
  { clave: 'amperaje', nombre: 'Consumo del compresor', unidad: 'A' },
  { clave: 'voltaje', nombre: 'Voltaje de alimentación', unidad: 'V' },
];

export const UNIDADES = ['UND', 'KG', 'M', 'L', 'GLN', 'JGO', 'PZA'];
