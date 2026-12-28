/**
 * Capa de proveedores de IA. La app no depende de un proveedor concreto: la empresa elige
 * cuál usar (Gemini, cualquier servicio compatible con OpenAI, o Claude/Anthropic), pega su
 * clave de API y, si hace falta, la URL base. Aquí se traduce una misma petición al formato
 * de cada proveedor. La clave vive solo en memoria del servidor; nunca se guarda ni se registra.
 */

export class ErrorIa extends Error {}

/** Un fragmento de la petición: texto, o un archivo (imagen/PDF) en base64. */
interface ParteTexto {
  text: string;
}
interface ParteImagen {
  inline_data: { mime_type: string; data: string };
}
export type Parte = ParteTexto | ParteImagen;

/** Conexión de IA de la empresa (ya descifrada). */
export interface Conexion {
  proveedor: string;
  modelo: string;
  clave: string;
  url?: string | null;
}

type Familia = 'gemini' | 'openai' | 'claude';

/** Normaliza el nombre del proveedor a una de las tres familias soportadas. */
function familia(proveedor: string): Familia {
  const p = (proveedor || '').toLowerCase();
  if (p === 'claude' || p === 'anthropic') return 'claude';
  if (p === 'openai' || p === 'openai-compatible' || p === 'compatible' || p === 'custom') return 'openai';
  return 'gemini';
}

/** Modelo por defecto si la empresa no indicó uno (puede cambiarlo en Configuración). */
const MODELO_DEFECTO: Record<Familia, string> = {
  gemini: 'gemini-flash-latest',
  openai: 'gpt-4o-mini',
  claude: 'claude-3-5-haiku-latest',
};

const es = (f: Familia): string =>
  f === 'gemini' ? 'Google Gemini' : f === 'claude' ? 'Claude (Anthropic)' : 'el proveedor de IA';

const parteEsImagen = (p: Parte): p is ParteImagen => 'inline_data' in p;

/** Quita el envoltorio ```json ... ``` que algunos modelos agregan, para poder parsear el JSON. */
function limpiarJson(texto: string): string {
  const t = texto.trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return (m ? m[1] : t).trim();
}

const TIMEOUT_MS = 25_000;

async function pedir(url: string, cabeceras: Record<string, string>, cuerpo: unknown): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...cabeceras }, body: JSON.stringify(cuerpo), signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// ─── Gemini (Google) ────────────────────────────────────────────────
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
/**
 * Modelos de respaldo gratuitos de Google: si el configurado está saturado o no existe, se prueban
 * en orden. `gemini-flash-latest` es un alias que Google mantiene apuntando al flash vigente.
 */
const GEMINI_RESPALDO = ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash-lite', 'gemini-2.0-flash'];

async function generarGemini(cx: Conexion, partes: Parte[], jsonOut: boolean): Promise<string> {
  const cuerpo = {
    contents: [{ parts: partes }],
    generationConfig: { temperature: 0, ...(jsonOut ? { responseMimeType: 'application/json' } : {}) },
  };
  const modelo = cx.modelo || MODELO_DEFECTO.gemini;
  const modelos = [modelo, ...GEMINI_RESPALDO.filter((m) => m !== modelo)];
  let huboSaturacion = false;
  let huboRed = false;
  let ultimoEstado = 0;
  const INTENTOS = 2;
  for (const m of modelos) {
    for (let intento = 0; intento < INTENTOS; intento++) {
      let res: Response;
      try {
        res = await pedir(`${GEMINI_BASE}/${encodeURIComponent(m)}:generateContent`, { 'x-goog-api-key': cx.clave }, cuerpo);
      } catch {
        huboRed = true;
        break;
      }
      if (res.status === 400 || res.status === 403) throw new ErrorIa('La clave de IA no es válida o no tiene permiso. Revísala en Configuración → Conexión con IA.');
      if (res.status === 429) throw new ErrorIa('Se alcanzó el límite de la IA por ahora. Inténtalo en unos minutos.');
      if (res.status === 503 || res.status === 500) {
        huboSaturacion = true;
        ultimoEstado = res.status;
        if (intento < INTENTOS - 1) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        break;
      }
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
      break;
    }
  }
  if (huboSaturacion) throw new ErrorIa('La IA de Google está saturada en este momento. Espera unos segundos e inténtalo de nuevo.');
  if (huboRed) throw new ErrorIa('La IA no respondió a tiempo (suele ser por mucha demanda). Espera unos segundos e inténtalo de nuevo.');
  if (ultimoEstado === 404) throw new ErrorIa('El modelo de IA configurado no existe. Cambia el nombre del modelo en Configuración → Conexión con IA.');
  throw new ErrorIa('La IA no devolvió resultado. Inténtalo de nuevo o prueba con un archivo más claro.');
}

// ─── OpenAI y compatibles ───────────────────────────────────────────
async function generarOpenAI(cx: Conexion, partes: Parte[], jsonOut: boolean): Promise<string> {
  const base = (cx.url || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const contenido = partes.map((p) => {
    if (!parteEsImagen(p)) return { type: 'text', text: p.text };
    if (p.inline_data.mime_type === 'application/pdf') {
      throw new ErrorIa('Este proveedor no lee archivos PDF. Sube una foto del reporte, o usa Gemini o Claude para los PDF.');
    }
    return { type: 'image_url', image_url: { url: `data:${p.inline_data.mime_type};base64,${p.inline_data.data}` } };
  });
  const cuerpo = {
    model: cx.modelo || MODELO_DEFECTO.openai,
    temperature: 0,
    messages: [{ role: 'user', content: contenido }],
    ...(jsonOut ? { response_format: { type: 'json_object' } } : {}),
  };
  let res: Response;
  try {
    res = await pedir(`${base}/chat/completions`, { authorization: `Bearer ${cx.clave}` }, cuerpo);
  } catch {
    throw new ErrorIa('La IA no respondió a tiempo. Revisa la URL del proveedor e inténtalo de nuevo.');
  }
  if (res.status === 401 || res.status === 403) throw new ErrorIa('La clave de IA no es válida o no tiene permiso. Revísala en Configuración → Conexión con IA.');
  if (res.status === 429) throw new ErrorIa('Se alcanzó el límite de la IA por ahora. Inténtalo en unos minutos.');
  if (res.status === 404) throw new ErrorIa('No se encontró el modelo o la URL del proveedor. Revísalos en Configuración → Conexión con IA.');
  if (res.status === 503 || res.status === 500) throw new ErrorIa('El proveedor de IA está saturado o con una falla pasajera. Inténtalo en unos segundos.');
  if (!res.ok) throw new ErrorIa('La IA devolvió un error. Revisa la conexión en Configuración → Conexión con IA.');
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const texto = data.choices?.[0]?.message?.content ?? '';
  if (!texto.trim()) throw new ErrorIa('La IA no devolvió resultado. Inténtalo de nuevo.');
  return texto;
}

// ─── Claude (Anthropic) ─────────────────────────────────────────────
async function generarClaude(cx: Conexion, partes: Parte[]): Promise<string> {
  const base = (cx.url || 'https://api.anthropic.com').replace(/\/+$/, '');
  const contenido = partes.map((p) => {
    if (!parteEsImagen(p)) return { type: 'text', text: p.text };
    if (p.inline_data.mime_type === 'application/pdf') {
      return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.inline_data.data } };
    }
    return { type: 'image', source: { type: 'base64', media_type: p.inline_data.mime_type, data: p.inline_data.data } };
  });
  const cuerpo = {
    model: cx.modelo || MODELO_DEFECTO.claude,
    max_tokens: 4096,
    temperature: 0,
    messages: [{ role: 'user', content: contenido }],
  };
  let res: Response;
  try {
    res = await pedir(`${base}/v1/messages`, { 'x-api-key': cx.clave, 'anthropic-version': '2023-06-01' }, cuerpo);
  } catch {
    throw new ErrorIa('La IA no respondió a tiempo. Revisa la conexión e inténtalo de nuevo.');
  }
  if (res.status === 401 || res.status === 403) throw new ErrorIa('La clave de IA no es válida o no tiene permiso. Revísala en Configuración → Conexión con IA.');
  if (res.status === 429) throw new ErrorIa('Se alcanzó el límite de la IA por ahora. Inténtalo en unos minutos.');
  if (res.status === 404) throw new ErrorIa('No se encontró el modelo de Claude. Revísalo en Configuración → Conexión con IA.');
  if (res.status === 503 || res.status === 500 || res.status === 529) throw new ErrorIa('El proveedor de IA está saturado o con una falla pasajera. Inténtalo en unos segundos.');
  if (!res.ok) throw new ErrorIa('La IA devolvió un error. Revisa la conexión en Configuración → Conexión con IA.');
  const data = (await res.json()) as { content?: { type?: string; text?: string }[] };
  const texto = (data.content ?? []).map((b) => (b.type === 'text' ? (b.text ?? '') : '')).join('');
  if (!texto.trim()) throw new ErrorIa('La IA no devolvió resultado. Inténtalo de nuevo.');
  return texto;
}

/**
 * Punto único de llamada a la IA. Despacha al proveedor configurado y devuelve el texto del modelo.
 * Con `jsonOut` se pide/limpia una respuesta JSON para que los lectores puedan parsearla.
 */
export async function generar(cx: Conexion, partes: Parte[], jsonOut: boolean): Promise<string> {
  const f = familia(cx.proveedor);
  if (f !== 'gemini' && !cx.clave) throw new ErrorIa(`Falta la clave de ${es(f)}. Configúrala en Configuración → Conexión con IA.`);
  const texto = f === 'gemini' ? await generarGemini(cx, partes, jsonOut) : f === 'openai' ? await generarOpenAI(cx, partes, jsonOut) : await generarClaude(cx, partes);
  return jsonOut ? limpiarJson(texto) : texto;
}
