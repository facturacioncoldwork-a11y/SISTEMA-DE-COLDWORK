import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Cifrado de las credenciales de SUNAT (AES-256-GCM). La clave vive solo en el servidor
 * (SUNAT_CLAVE_CIFRADO); en la base queda únicamente el texto cifrado "v1.<iv>.<tag>.<datos>".
 * Se asocia al id de la empresa (AAD): un secreto copiado a otra empresa no se descifra.
 */
const VERSION = 'v1';

function clave(secreto: string): Buffer {
  return createHash('sha256').update(secreto, 'utf8').digest();
}

export function cifrar(texto: string, secreto: string, empresaId: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave(secreto), iv);
  c.setAAD(Buffer.from(empresaId, 'utf8'));
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  const b64 = (b: Buffer) => b.toString('base64');
  return [VERSION, b64(iv), b64(c.getAuthTag()), b64(datos)].join('.');
}

export function descifrar(cifrado: string, secreto: string, empresaId: string): string {
  const [v, iv, tag, datos] = cifrado.split('.');
  if (v !== VERSION || !iv || !tag || !datos) throw new Error('Formato de secreto desconocido');
  const d = createDecipheriv('aes-256-gcm', clave(secreto), Buffer.from(iv, 'base64'));
  d.setAAD(Buffer.from(empresaId, 'utf8'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(datos, 'base64')), d.final()]).toString('utf8');
}
