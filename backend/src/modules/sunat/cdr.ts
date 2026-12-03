import JSZip from 'jszip';

export interface Cdr {
  /** 0 = aceptada; 4000+ = aceptada con observaciones; 2000-3999 = rechazada. */
  codigo: string;
  descripcion: string;
  observaciones: string[];
  aceptada: boolean;
  /** Enlace de consulta que SUNAT incluye para el código QR (si lo trae). */
  enlace: string;
}

const texto = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();

/** Lee la constancia de recepción (CDR) que devuelve SUNAT: un zip con el ApplicationResponse. */
export async function leerCdr(zipBase64: string): Promise<Cdr> {
  const zip = await JSZip.loadAsync(Buffer.from(zipBase64, 'base64'));
  const archivo = Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('.xml'));
  if (!archivo) throw new Error('La constancia de SUNAT no trae el XML');
  const xml = await archivo.async('string');

  const respuesta = /<(?:\w+:)?Response>([\s\S]*?)<\/(?:\w+:)?Response>/.exec(xml)?.[1] ?? xml;
  const codigo = texto(/<(?:\w+:)?ResponseCode[^>]*>([^<]*)</.exec(respuesta)?.[1] ?? '');
  const descripcion = texto(/<(?:\w+:)?Description[^>]*>([^<]*)</.exec(respuesta)?.[1] ?? '');
  const observaciones = [...xml.matchAll(/<(?:\w+:)?Note[^>]*>([^<]*)</g)].map((m) => texto(m[1] ?? '')).filter(Boolean);
  const enlace = /https:\/\/[a-z0-9.-]*sunat\.gob\.pe\/[^\s<"']+/i.exec(xml)?.[0] ?? '';
  const n = Number(codigo);
  return { codigo, descripcion, observaciones, aceptada: codigo !== '' && (n === 0 || n >= 4000), enlace: texto(enlace) };
}
