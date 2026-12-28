/**
 * Funciones de IA del informe (lectura de placa, avance, reportes Testo, redacción y asistente).
 * No dependen de un proveedor concreto: arman el prompt y las partes, y delegan la llamada en la
 * capa de proveedores (`proveedores.ts`), que despacha a Gemini, a un servicio compatible con
 * OpenAI o a Claude según lo que la empresa haya configurado. No se guarda ni registra la clave.
 */

import { ErrorIa, generar, type Conexion, type Parte } from './proveedores.js';

export { ErrorIa, type Conexion } from './proveedores.js';

/** Lee la placa (nameplate) de un equipo de refrigeración y devuelve los campos. */
export async function leerPlaca(cx: Conexion, imagenBase64: string, mimeType: string) {
  const prompt =
    'Eres un asistente que lee la PLACA (nameplate) de un equipo de refrigeración industrial en la imagen. ' +
    'Devuelve SOLO un JSON con estas claves de texto: marca, modelo, serie, voltaje, refrigerante, capacidad, tipo. ' +
    'Usa string vacío si el dato no aparece. No inventes datos ni agregues explicación.';
  const texto = await generar(cx, [{ text: prompt }, { inline_data: { mime_type: mimeType, data: imagenBase64 } }], true);
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(texto) as Record<string, unknown>;
  } catch {
    throw new ErrorIa('La IA no devolvió datos legibles. Prueba con otra foto más clara de la placa.');
  }
  const s = (k: string) => (typeof obj[k] === 'string' ? (obj[k] as string).slice(0, 80).trim() : '');
  return { marca: s('marca'), modelo: s('modelo'), serie: s('serie'), voltaje: s('voltaje'), refrigerante: s('refrigerante'), capacidad: s('capacidad'), tipo: s('tipo') };
}

/** Pasa a limpio notas del técnico en pasos (una acción por línea). */
export async function ordenarPasos(cx: Conexion, texto: string): Promise<string> {
  const prompt =
    'Ordena estas notas de un técnico de refrigeración en pasos claros, una acción por línea, en español, ' +
    'sin numeración ni viñetas, respetando lo que hizo sin inventar. Devuelve solo el texto:\n\n' + texto;
  const r = await generar(cx, [{ text: prompt }], false);
  return r.trim().slice(0, 4000);
}

/** Corrige ortografía y mejora la redacción sin inventar ni cambiar los datos técnicos. */
export async function redactar(cx: Conexion, texto: string): Promise<string> {
  const prompt =
    'Corrige la ortografía y redacta de forma profesional y clara las siguientes notas de un técnico de ' +
    'refrigeración industrial, en español. No inventes ni agregues información y conserva tal cual los datos ' +
    'técnicos (marcas, modelos, números, mediciones). Mantén una línea por acción si ya venían así. ' +
    'Devuelve solo el texto corregido:\n\n' + texto;
  const r = await generar(cx, [{ text: prompt }], false);
  return r.trim().slice(0, 4000);
}

export interface AvanceArea {
  nombre: string;
  detalle: string;
}
export interface AvanceCuadro {
  titulo: string;
  columnas: string[];
  filas: string[][];
}
export interface Avance {
  areas: AvanceArea[];
  cuadros: AvanceCuadro[];
}

const t = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Lee la(s) foto(s) y/o nota del avance del técnico y devuelve áreas y cuadros en el formato del
 * informe COLD WORK. No inventa datos; lo que arme el técnico lo revisa y corrige a mano después.
 */
export async function leerAvance(
  cx: Conexion,
  imagenes: { data: string; mime: string }[],
  nota: string,
): Promise<Avance> {
  const prompt =
    'Eres un ingeniero de refrigeración industrial que ayuda a un técnico a redactar su informe de campo ' +
    '(cámaras frigoríficas, túneles de congelado, salas de máquinas, compresores, condensadores, evaporadores, ' +
    'packing). Observa con atención la(s) foto(s) y la nota del técnico y DESCRIBE lo que se ve estar haciendo o ' +
    'revisando: qué equipo o componente aparece (compresor, condensador, evaporador, tablero eléctrico, tuberías, ' +
    'manómetros, aislamiento…), en qué estado se ve y qué trabajo parece realizarse (limpieza, cambio de repuesto, ' +
    'medición, soldadura, carga de gas, revisión eléctrica…). Devuelve SOLO un JSON con esta forma exacta:\n' +
    '{ "areas": [ { "nombre": "", "detalle": "" } ], "cuadros": [ { "titulo": "", "columnas": [""], "filas": [[""]] } ] }\n' +
    '- "areas": agrupa por zona o parte del trabajo (p. ej. Sala de máquinas, Cámara de congelado, Tablero eléctrico). ' +
    '"detalle": lo observado y las acciones, una por línea, en español claro y profesional de refrigeración.\n' +
    '- "cuadros": SOLO si en la imagen se leen valores de medición (amperaje, voltaje, megado/aislamiento, ' +
    'resistencias, presiones). "columnas" son los encabezados y "filas" las filas de valores, todo como texto.\n' +
    '- Describe lo que razonablemente se ve, aunque no sea exacto, pero NO inventes números, marcas ni mediciones ' +
    'que no puedas leer. Si un número no se distingue, descríbelo con palabras en el detalle en vez de inventarlo. ' +
    'Si no hay cuadros con valores legibles, pon [].\n' +
    'Devuelve solo el JSON, sin explicación.';
  const partes: Parte[] = [{ text: prompt }];
  if (nota.trim()) partes.push({ text: 'Nota del técnico: ' + nota.trim().slice(0, 2000) });
  for (const im of imagenes) partes.push({ inline_data: { mime_type: im.mime, data: im.data } });

  const crudo = await generar(cx, partes, true);
  let obj: { areas?: unknown; cuadros?: unknown };
  try {
    obj = JSON.parse(crudo) as { areas?: unknown; cuadros?: unknown };
  } catch {
    throw new ErrorIa('La IA no devolvió datos legibles. Prueba con otra foto más clara o escribe una nota.');
  }

  const areas: AvanceArea[] = (Array.isArray(obj.areas) ? obj.areas : [])
    .slice(0, 12)
    .map((a) => {
      const o = (a ?? {}) as Record<string, unknown>;
      return { nombre: t(o['nombre'], 80), detalle: t(o['detalle'], 4000) };
    })
    .filter((a) => a.nombre || a.detalle);

  const cuadros: AvanceCuadro[] = (Array.isArray(obj.cuadros) ? obj.cuadros : [])
    .slice(0, 8)
    .map((c) => {
      const o = (c ?? {}) as Record<string, unknown>;
      const columnas = (Array.isArray(o['columnas']) ? o['columnas'] : []).slice(0, 8).map((x) => t(x, 40));
      const filas = (Array.isArray(o['filas']) ? o['filas'] : [])
        .slice(0, 50)
        .map((f) => (Array.isArray(f) ? f.slice(0, columnas.length || 8).map((x) => t(x, 60)) : []))
        .filter((f) => f.length);
      return { titulo: t(o['titulo'], 80), columnas, filas };
    })
    .filter((c) => c.columnas.length);

  if (!areas.length && !cuadros.length) {
    throw new ErrorIa('La IA no encontró datos para el informe. Prueba con una foto más clara o escribe una nota.');
  }
  return { areas, cuadros };
}

// ─── Asistente conversacional del informe ───────────────────────────
export interface InformeEditable {
  diagnostico?: string;
  trabajos?: string;
  recomendaciones?: string;
  areas?: AvanceArea[];
  cuadros?: AvanceCuadro[];
}

export interface EntradaAsistente {
  informe: InformeEditable;
  contexto?: { equipo?: string; tipo?: string };
  instruccion: string;
  preferencias: string[];
}

export interface SalidaAsistente {
  cambios: InformeEditable;
  mensaje: string;
  preferenciaAprendida: string;
}

function limpiarAreas(v: unknown): AvanceArea[] {
  return (Array.isArray(v) ? v : [])
    .slice(0, 12)
    .map((a) => {
      const o = (a ?? {}) as Record<string, unknown>;
      return { nombre: t(o['nombre'], 80), detalle: t(o['detalle'], 4000) };
    })
    .filter((a) => a.nombre || a.detalle);
}

function limpiarCuadros(v: unknown): AvanceCuadro[] {
  return (Array.isArray(v) ? v : [])
    .slice(0, 8)
    .map((c) => {
      const o = (c ?? {}) as Record<string, unknown>;
      const columnas = (Array.isArray(o['columnas']) ? o['columnas'] : []).slice(0, 8).map((x) => t(x, 40));
      const filas = (Array.isArray(o['filas']) ? o['filas'] : [])
        .slice(0, 50)
        .map((f) => (Array.isArray(f) ? f.slice(0, columnas.length || 8).map((x) => t(x, 60)) : []))
        .filter((f) => f.length);
      return { titulo: t(o['titulo'], 80), columnas, filas };
    })
    .filter((c) => c.columnas.length);
}

/**
 * Asistente conversacional del informe. Recibe el informe actual, una instrucción en lenguaje natural
 * y las preferencias aprendidas (de la empresa y del técnico), y devuelve SOLO los campos que cambia,
 * un mensaje corto de qué hizo y, si detecta un gusto duradero, la preferencia a recordar.
 * Nunca inventa datos técnicos (números, marcas, mediciones, fechas): solo reescribe y reorganiza.
 */
export async function asistenteInforme(cx: Conexion, datos: EntradaAsistente): Promise<SalidaAsistente> {
  const prefs = datos.preferencias.filter((p) => p && p.trim()).slice(0, 40);
  const prompt =
    'Eres un ingeniero de refrigeración industrial que ayuda a redactar y ordenar el INFORME TÉCNICO de servicio ' +
    'de COLD WORK (español de Perú). Recibes el informe actual (JSON), una instrucción del usuario y una lista de ' +
    'preferencias de estilo que debes respetar siempre.\n' +
    'Reglas:\n' +
    '- Aplica SOLO lo que pide la instrucción y las preferencias. Devuelve ÚNICAMENTE los campos que cambies.\n' +
    '- Redacta en español formal, claro y profesional de refrigeración. NO uses viñetas ni numeración salvo que la ' +
    'instrucción o una preferencia lo pidan.\n' +
    '- NUNCA inventes ni alteres datos técnicos: números, mediciones, amperajes, presiones, marcas, modelos, series, ' +
    'fechas y los valores de las filas de los cuadros se conservan tal cual. Solo puedes reordenar, reagrupar o ' +
    'mejorar la redacción de los textos.\n' +
    '- "areas" es una lista { nombre, detalle } (detalle: una acción por línea). "cuadros" es { titulo, columnas, filas }.\n' +
    '- Si la instrucción revela un gusto duradero del usuario (p. ej. tono siempre formal, no usar viñetas, ordenar ' +
    'trabajos por área), ponlo en "preferenciaAprendida" como una frase corta en imperativo; si es algo puntual, deja "".\n' +
    'Devuelve SOLO un JSON con esta forma exacta:\n' +
    '{ "cambios": { "diagnostico": "", "trabajos": "", "recomendaciones": "", "areas": [ { "nombre": "", "detalle": "" } ], ' +
    '"cuadros": [ { "titulo": "", "columnas": [""], "filas": [[""]] } ] }, "mensaje": "", "preferenciaAprendida": "" }\n' +
    'Incluye dentro de "cambios" solo las claves que realmente modificas. "mensaje": una frase de qué hiciste.';

  const entrada = {
    contexto: { equipo: t(datos.contexto?.equipo, 160), tipo: t(datos.contexto?.tipo, 80) },
    preferencias: prefs,
    instruccion: t(datos.instruccion, 500),
    informe_actual: {
      diagnostico: t(datos.informe.diagnostico, 4000),
      trabajos: t(datos.informe.trabajos, 4000),
      recomendaciones: t(datos.informe.recomendaciones, 4000),
      areas: limpiarAreas(datos.informe.areas),
      cuadros: limpiarCuadros(datos.informe.cuadros),
    },
  };

  const crudo = await generar(cx, [{ text: prompt }, { text: JSON.stringify(entrada) }], true);
  let obj: { cambios?: unknown; mensaje?: unknown; preferenciaAprendida?: unknown };
  try {
    obj = JSON.parse(crudo) as typeof obj;
  } catch {
    throw new ErrorIa('La IA no devolvió un resultado válido. Vuelve a intentarlo o reformula la instrucción.');
  }

  const c = (obj.cambios ?? {}) as Record<string, unknown>;
  const cambios: InformeEditable = {};
  if (typeof c['diagnostico'] === 'string') cambios.diagnostico = t(c['diagnostico'], 4000);
  if (typeof c['trabajos'] === 'string') cambios.trabajos = t(c['trabajos'], 4000);
  if (typeof c['recomendaciones'] === 'string') cambios.recomendaciones = t(c['recomendaciones'], 4000);
  if (c['areas'] !== undefined) cambios.areas = limpiarAreas(c['areas']);
  if (c['cuadros'] !== undefined) cambios.cuadros = limpiarCuadros(c['cuadros']);

  if (!Object.keys(cambios).length) {
    throw new ErrorIa('La IA no propuso cambios. Prueba a reformular la instrucción.');
  }
  return {
    cambios,
    mensaje: t(obj.mensaje, 300) || 'Listo, apliqué los cambios al informe.',
    preferenciaAprendida: t(obj.preferenciaAprendida, 300),
  };
}

// ─── Lectura de reportes de instrumentos (Testo) ─────────────────────
export interface LecturaTesto {
  cuadros: AvanceCuadro[];
  mediciones: { clave: string; valor: number | null }[];
}

const CLAVES_MEDICION = ['presionAlta', 'presionBaja', 'tempCamara', 'tempAmbiente'] as const;
const aNumero = (v: unknown): number | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v.replace(',', '.').replace(/[^0-9.\-]/g, ''));
    if (v.trim() && Number.isFinite(n)) return n;
  }
  return null;
};

/**
 * Lee el reporte de un instrumento Testo (PDF o imagen) y extrae sus valores a un cuadro técnico,
 * y a las mediciones estándar cuando se reconocen. NO inventa valores: copia lo que aparece en el reporte.
 */
export async function leerTesto(cx: Conexion, archivo: { data: string; mime: string }): Promise<LecturaTesto> {
  const prompt =
    'Eres un ingeniero de refrigeración industrial. El archivo adjunto es un REPORTE de un instrumento de ' +
    'medición (marca Testo u otro): manómetro/analizador con presiones, temperaturas, recalentamiento ' +
    '(superheat), subenfriamiento (subcooling), vacío, etc. Extrae EXACTAMENTE los valores que aparecen; ' +
    'NO inventes ni estimes nada. Devuelve SOLO un JSON con esta forma:\n' +
    '{ "cuadro": { "titulo": "Reporte Testo", "columnas": ["Parámetro", "Valor", "Unidad"], "filas": [["", "", ""]] }, ' +
    '"mediciones": { "presionAlta": null, "presionBaja": null, "tempCamara": null, "tempAmbiente": null } }\n' +
    '- "cuadro.filas": una fila por cada parámetro medido que aparezca (parámetro, valor, unidad), como texto.\n' +
    '- "mediciones": solo si se reconocen: presionAlta (presión de alta/descarga), presionBaja (presión de baja/succión), ' +
    'tempCamara (temperatura de cámara/evaporación), tempAmbiente (temperatura ambiente). Usa número o null; no inventes.\n' +
    'Devuelve solo el JSON, sin explicación.';

  const crudo = await generar(cx, [{ text: prompt }, { inline_data: { mime_type: archivo.mime, data: archivo.data } }], true);
  let obj: { cuadro?: unknown; mediciones?: unknown };
  try {
    obj = JSON.parse(crudo) as typeof obj;
  } catch {
    throw new ErrorIa('La IA no pudo leer el reporte. Prueba con un PDF o una foto más clara.');
  }

  const cuadros = limpiarCuadros(obj.cuadro ? [obj.cuadro] : []);
  const med = (obj.mediciones ?? {}) as Record<string, unknown>;
  const mediciones = CLAVES_MEDICION.map((clave) => ({ clave, valor: aNumero(med[clave]) })).filter((m) => m.valor !== null);

  if (!cuadros.length && !mediciones.length) {
    throw new ErrorIa('No se reconocieron valores en el reporte. Revisa que sea el reporte del instrumento.');
  }
  return { cuadros, mediciones };
}
