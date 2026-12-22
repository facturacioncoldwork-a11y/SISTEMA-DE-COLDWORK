/**
 * Llamada a Google Gemini (plan gratuito con la clave de la empresa). La clave viaja en la
 * cabecera x-goog-api-key (nunca en la URL, para que no quede en logs). Devuelve el texto del modelo.
 * No se guarda ni registra la clave ni la imagen.
 */

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export class ErrorIa extends Error {}

interface ParteTexto {
  text: string;
}
interface ParteImagen {
  inline_data: { mime_type: string; data: string };
}
type Parte = ParteTexto | ParteImagen;

/**
 * Modelos de respaldo (gratuitos de Google). Si el modelo configurado está saturado o no existe,
 * se prueba con estos en orden para que la IA siga funcionando. `gemini-flash-latest` es un alias
 * que Google mantiene apuntando al modelo flash vigente, así que casi siempre responde.
 */
const MODELOS_RESPALDO = [
  'gemini-flash-latest', // alias al flash vigente de Google
  'gemini-3.8-flash', // flash más nuevo (gratuito)
  'gemini-2.5-flash-lite', // lite: cuota gratis aparte y suele estar menos saturado
  'gemini-2.5-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash',
];

async function generar(modelo: string, clave: string, partes: Parte[], jsonOut: boolean): Promise<string> {
  const cuerpo = JSON.stringify({
    contents: [{ parts: partes }],
    generationConfig: { temperature: 0, ...(jsonOut ? { responseMimeType: 'application/json' } : {}) },
  });
  // Probamos el modelo configurado y, si está saturado (503/500) o no existe (404), pasamos a los
  // de respaldo. Cada modelo se reintenta un par de veces con una pausa corta antes de pasar al siguiente.
  const modelos = [modelo, ...MODELOS_RESPALDO.filter((m) => m !== modelo)];
  let huboSaturacion = false;
  let huboRed = false;
  let ultimoEstado = 0;
  // Con varios modelos de respaldo, 2 intentos por modelo bastan: así, si toda la cuota gratuita de
  // Google está saturada, el usuario recibe el aviso en pocos segundos en vez de esperar un minuto.
  const INTENTOS = 2;
  for (const m of modelos) {
    for (let intento = 0; intento < INTENTOS; intento++) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 25_000);
      let res: Response;
      try {
        res = await fetch(`${BASE}/${encodeURIComponent(m)}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': clave },
          body: cuerpo,
          signal: ctrl.signal,
        });
      } catch {
        // Corte de red o tiempo agotado (el modelo se colgó): probamos el siguiente de respaldo.
        clearTimeout(t);
        huboRed = true;
        break;
      }
      clearTimeout(t);
      // Clave inválida/sin permiso o límite de cuota: probar otros modelos no ayuda.
      if (res.status === 400 || res.status === 403) throw new ErrorIa('La clave de IA no es válida o no tiene permiso. Revísala en Configuración → Conexión con IA.');
      if (res.status === 429) throw new ErrorIa('Se alcanzó el límite gratuito de la IA por ahora. Inténtalo en unos minutos.');
      // Saturado o error pasajero: reintenta el mismo modelo y, si sigue, pasa al siguiente de respaldo.
      if (res.status === 503 || res.status === 500) {
        huboSaturacion = true;
        ultimoEstado = res.status;
        if (intento < INTENTOS - 1) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        break;
      }
      // Modelo inexistente: pasa directamente al siguiente de respaldo.
      if (res.status === 404) {
        ultimoEstado = 404;
        break;
      }
      if (!res.ok) {
        ultimoEstado = res.status;
        break;
      }
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const texto = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      if (texto.trim()) return texto;
      ultimoEstado = 0; // respuesta vacía: probamos el siguiente modelo
      break;
    }
  }
  if (huboSaturacion) throw new ErrorIa('La IA de Google está saturada en este momento. Espera unos segundos e inténtalo de nuevo.');
  if (huboRed) throw new ErrorIa('La IA de Google no respondió a tiempo (suele ser por mucha demanda). Espera unos segundos e inténtalo de nuevo.');
  if (ultimoEstado === 404) throw new ErrorIa('El modelo de IA configurado no existe. Cambia el nombre del modelo en Configuración → Conexión con IA.');
  throw new ErrorIa('La IA no devolvió resultado. Inténtalo de nuevo o prueba con otra foto más clara.');
}

/** Lee la placa (nameplate) de un equipo de refrigeración y devuelve los campos. */
export async function leerPlaca(modelo: string, clave: string, imagenBase64: string, mimeType: string) {
  const prompt =
    'Eres un asistente que lee la PLACA (nameplate) de un equipo de refrigeración industrial en la imagen. ' +
    'Devuelve SOLO un JSON con estas claves de texto: marca, modelo, serie, voltaje, refrigerante, capacidad, tipo. ' +
    'Usa string vacío si el dato no aparece. No inventes datos ni agregues explicación.';
  const texto = await generar(modelo, clave, [{ text: prompt }, { inline_data: { mime_type: mimeType, data: imagenBase64 } }], true);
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
export async function ordenarPasos(modelo: string, clave: string, texto: string): Promise<string> {
  const prompt =
    'Ordena estas notas de un técnico de refrigeración en pasos claros, una acción por línea, en español, ' +
    'sin numeración ni viñetas, respetando lo que hizo sin inventar. Devuelve solo el texto:\n\n' + texto;
  const r = await generar(modelo, clave, [{ text: prompt }], false);
  return r.trim().slice(0, 4000);
}

/** Corrige ortografía y mejora la redacción sin inventar ni cambiar los datos técnicos. */
export async function redactar(modelo: string, clave: string, texto: string): Promise<string> {
  const prompt =
    'Corrige la ortografía y redacta de forma profesional y clara las siguientes notas de un técnico de ' +
    'refrigeración industrial, en español. No inventes ni agregues información y conserva tal cual los datos ' +
    'técnicos (marcas, modelos, números, mediciones). Mantén una línea por acción si ya venían así. ' +
    'Devuelve solo el texto corregido:\n\n' + texto;
  const r = await generar(modelo, clave, [{ text: prompt }], false);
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
  modelo: string,
  clave: string,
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

  const crudo = await generar(modelo, clave, partes, true);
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
