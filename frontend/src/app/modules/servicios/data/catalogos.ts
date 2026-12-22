import type { EstadoOrden, Prioridad, TipoServicio } from '../models/servicios.model';

/** Catálogos del área técnica (refrigeración industrial, Perú). */

export const TIPOS_SERVICIO: Record<TipoServicio, { nombre: string; icono: string }> = {
  preventivo: { nombre: 'Mantenimiento preventivo', icono: 'pi pi-calendar' },
  correctivo: { nombre: 'Mantenimiento correctivo', icono: 'pi pi-wrench' },
  instalacion: { nombre: 'Instalación', icono: 'pi pi-box' },
  emergencia: { nombre: 'Emergencia', icono: 'pi pi-bolt' },
  inspeccion: { nombre: 'Inspección / diagnóstico', icono: 'pi pi-search' },
};

export const PRIORIDADES: Record<Prioridad, { nombre: string; clase: string }> = {
  baja: { nombre: 'Baja', clase: 'sin-punto' },
  media: { nombre: 'Media', clase: 'ok' },
  alta: { nombre: 'Alta', clase: 'bajo' },
  urgente: { nombre: 'Urgente', clase: 'agotado' },
};

export const ESTADOS_ORDEN: Record<EstadoOrden, { nombre: string; icono: string; clase: string }> = {
  programada: { nombre: 'Programada', icono: 'pi pi-calendar', clase: 'sin-punto' },
  en_curso: { nombre: 'En curso', icono: 'pi pi-play', clase: 'bajo' },
  por_firmar: { nombre: 'Por firmar', icono: 'pi pi-pencil', clase: 'critico' },
  cerrada: { nombre: 'Cerrada', icono: 'pi pi-check', clase: 'ok' },
};

/**
 * Análisis de Trabajo Seguro (ATS): se marca antes de empezar.
 * Ley 29783 y DS 005-2012-TR (Seguridad y Salud en el Trabajo); SCTR por Ley 26790.
 */
export const ATS = [
  { clave: 'epp', texto: 'Uso EPP completo (lentes, guantes, zapatos de seguridad, casco)' },
  { clave: 'sctr', texto: 'SCTR vigente (salud y pensión)' },
  { clave: 'loto', texto: 'Equipo desenergizado con bloqueo y etiquetado (LOTO)' },
  { clave: 'area', texto: 'Área señalizada y sin personas ajenas' },
  { clave: 'herramientas', texto: 'Herramientas y manómetros en buen estado' },
  { clave: 'altura', texto: 'Si hay trabajo en altura: arnés y línea de vida' },
  { clave: 'gas', texto: 'Ventilación y extintor cerca al manipular refrigerante' },
];

/** Mediciones de campo de un equipo de refrigeración. */
export const MEDICIONES = [
  { clave: 'presionAlta', nombre: 'Presión de alta (descarga)', unidad: 'psi' },
  { clave: 'presionBaja', nombre: 'Presión de baja (succión)', unidad: 'psi' },
  { clave: 'tempCamara', nombre: 'Temperatura de cámara', unidad: '°C' },
  { clave: 'tempAmbiente', nombre: 'Temperatura ambiente', unidad: '°C' },
  { clave: 'amperaje', nombre: 'Consumo del compresor', unidad: 'A' },
  { clave: 'voltaje', nombre: 'Voltaje de alimentación', unidad: 'V' },
];

export const TIPOS_EQUIPO = ['Cámara frigorífica', 'Chiller', 'Unidad condensadora', 'Aire acondicionado split', 'Vitrina refrigerada', 'Túnel de congelado'];

/** Áreas frecuentes del trabajo (para agregar rápido en el informe). */
export const AREAS_SUGERIDAS = [
  'Sala de máquinas',
  'Cámara de embarque',
  'Cámara de producto terminado',
  'Túnel de congelado',
  'Despacho',
  'Taller',
  'Condensadores',
  'Evaporadores',
];

/**
 * Cuadros técnicos listos (megado/aislamiento, resistencias, amperaje, voltaje).
 * `columnas` fija los encabezados; el técnico solo llena las filas. Basado en los informes reales.
 */
export const CUADROS_PRESET: { nombre: string; titulo: string; columnas: string[]; filas?: string[][] }[] = [
  {
    // Cuadro estrella de COLDWORK: el técnico pone el rango ideal de fábrica y el valor medido,
    // y en "Observación" marca si está DENTRO o FUERA DE RANGO. Filas típicas ya cargadas.
    nombre: 'Registro de funcionamiento del equipo',
    titulo: 'REGISTRO DE FUNCIONAMIENTO DE LOS EQUIPOS',
    columnas: ['Parámetro a evaluar', 'Ideal según fábrica', 'Del equipo', 'Observación'],
    filas: [
      ['HP PR. ALTA', '', '', ''],
      ['LP PR. BAJA', '', '', ''],
      ['T. CABEZAL COMPRESOR', '', '', ''],
      ['A. COMPRESOR', '', '', ''],
      ['P.D. ACEITE', '', '', ''],
      ['SH ÚTIL', '', '', ''],
      ['SH TOTAL', '', '', ''],
      ['T. AMBIENTE', '', '', ''],
      ['T. SUCCIÓN', '', '', ''],
      ['T. DESCARGA', '', '', ''],
      ['A. VENT. COND. #1', '', '', ''],
      ['A. VENT. COND. #2', '', '', ''],
      ['A. EVAPORADOR #1', '', '', ''],
      ['A. RESISTENCIA #1', '', '', ''],
      ['T. SET', '', '', ''],
    ],
  },
  { nombre: 'Aislamiento a tierra (megado)', titulo: 'Cuadro de aislamiento', columnas: ['Equipo / punto', 'L1 - Tierra', 'L2 - Tierra', 'L3 - Tierra', 'V. prueba', 'Estado'] },
  { nombre: 'Resistencia de bobina', titulo: 'Resistencia de bobina', columnas: ['Equipo / punto', 'L1-L2', 'L2-L3', 'L1-L3', 'Estado'] },
  { nombre: 'Amperaje por línea', titulo: 'Amperaje', columnas: ['Punto', 'L1 (A)', 'L2 (A)', 'L3 (A)', 'Nominal'] },
  { nombre: 'Voltaje por línea', titulo: 'Voltaje', columnas: ['Punto', 'L1-L2 (V)', 'L2-L3 (V)', 'L1-L3 (V)', 'Nominal'] },
  { nombre: 'Cuadro en blanco', titulo: 'Cuadro técnico', columnas: ['Columna 1', 'Columna 2', 'Columna 3'] },
];
