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

async function generar(modelo: string, clave: string, partes: Parte[], jsonOut: boolean): Promise<string> {
  const cuerpo = JSON.stringify({
    contents: [{ parts: partes }],
    generationConfig: { temperature: 0, ...(jsonOut ? { responseMimeType: 'application/json' } : {}) },
  });
  // El modelo gratuito de Google a veces responde 503 (saturado) o 500 pasajero: reintentamos
  // un par de veces con una pausa corta antes de darnos por vencidos.
  let res!: Response;
  for (let intento = 0; intento < 3; intento++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 30_000);
    try {
      res = await fetch(`${BASE}/${encodeURIComponent(modelo)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': clave },
        body: cuerpo,
        signal: ctrl.signal,
      });
    } catch {
      throw new ErrorIa('No se pudo contactar al servicio de IA. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      clearTimeout(t);
    }
    if ((res.status === 503 || res.status === 500) && intento < 2) {
      await new Promise((r) => setTimeout(r, 1500 * (intento + 1)));
      continue;
    }
    break;
  }
  if (res.status === 400 || res.status === 403) throw new ErrorIa('La clave de IA no es válida o no tiene permiso. Revísala en Configuración → Conexión con IA.');
  if (res.status === 404) throw new ErrorIa('El modelo de IA configurado no existe. Cambia el nombre del modelo en Configuración → Conexión con IA.');
  if (res.status === 429) throw new ErrorIa('Se alcanzó el límite gratuito de la IA por ahora. Inténtalo en unos minutos.');
  if (res.status === 503 || res.status === 500) throw new ErrorIa('La IA de Google está saturada en este momento. Espera unos segundos e inténtalo de nuevo.');
  if (!res.ok) throw new ErrorIa('El servicio de IA devolvió un error. Inténtalo más tarde.');
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const texto = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!texto.trim()) throw new ErrorIa('La IA no devolvió resultado. Prueba con otra foto más clara.');
  return texto;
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
    'Eres asistente de informes de un técnico de refrigeración industrial (cámaras, túneles, salas de ' +
    'máquinas, compresores, packing). A partir de la(s) foto(s) y/o la nota del técnico, devuelve SOLO un ' +
    'JSON con esta forma exacta:\n' +
    '{ "areas": [ { "nombre": "", "detalle": "" } ], "cuadros": [ { "titulo": "", "columnas": [""], "filas": [[""]] } ] }\n' +
    '- "areas": zonas o partes del trabajo (p. ej. Sala de máquinas, Cámara de congelado, Túnel). ' +
    '"detalle": las acciones realizadas, una por línea, en español claro y profesional.\n' +
    '- "cuadros": tablas de mediciones que aparezcan (amperaje, voltaje, megado/aislamiento, resistencias). ' +
    '"columnas" son los encabezados y "filas" las filas de valores, todo como texto.\n' +
    '- NO inventes datos: si algo no se ve, omítelo. Si no hay cuadros, pon [].\n' +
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
