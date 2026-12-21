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
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 30_000);
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': clave },
      body: JSON.stringify({
        contents: [{ parts: partes }],
        generationConfig: { temperature: 0, ...(jsonOut ? { responseMimeType: 'application/json' } : {}) },
      }),
      signal: ctrl.signal,
    });
  } catch {
    throw new ErrorIa('No se pudo contactar al servicio de IA. Revisa tu conexión e inténtalo de nuevo.');
  } finally {
    clearTimeout(t);
  }
  if (res.status === 400 || res.status === 403) throw new ErrorIa('La clave de IA no es válida o no tiene permiso. Revísala en Configuración → Conexión con IA.');
  if (res.status === 404) throw new ErrorIa('El modelo de IA configurado no existe. Cambia el nombre del modelo en Configuración → Conexión con IA.');
  if (res.status === 429) throw new ErrorIa('Se alcanzó el límite gratuito de la IA por ahora. Inténtalo en unos minutos.');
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
