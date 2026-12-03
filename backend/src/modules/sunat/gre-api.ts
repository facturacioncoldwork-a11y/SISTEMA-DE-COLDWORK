import { createHash } from 'node:crypto';
import JSZip from 'jszip';

/**
 * API REST de SUNAT para la GRE ("Manual de servicios web - plataforma nueva GRE").
 *  · Token: POST api-seguridad/v1/clientessol/<client_id>/oauth2/token/ (password grant, 1 hora).
 *  · Envío: POST api-cpe/v1/contribuyente/gem/comprobantes/<RUC-09-SERIE-NUMERO> → numTicket.
 *  · Ticket: GET api-cpe/v1/contribuyente/gem/comprobantes/envios/<ticket> → codRespuesta 0/98/99.
 * SUNAT no tiene ambiente de pruebas para la GRE: todo envío es real.
 */
const AUTH = 'https://api-seguridad.sunat.gob.pe/v1';
const API = 'https://api-cpe.sunat.gob.pe/v1';
const SCOPE = 'https://api-cpe.sunat.gob.pe';
const ESPERA_MS = 30_000;

export interface CredencialesGre {
  ruc: string;
  clientId: string;
  clientSecret: string;
  usuarioSol: string;
  claveSol: string;
}

export class ErrorSunat extends Error {
  constructor(
    message: string,
    readonly codigo = '',
  ) {
    super(message);
  }
}

const tokens = new Map<string, { token: string; vence: number }>();

/** Mensaje legible a partir de la respuesta de error de SUNAT. */
function mensajeDe(cuerpo: unknown, status: number): { msg: string; cod: string } {
  const c = (cuerpo ?? {}) as { msg?: string; error_description?: string; error?: string; cod?: string; errors?: { codError?: string; desError?: string }[] };
  const detalle = c.errors?.map((e) => `${e.codError ?? ''} ${e.desError ?? ''}`.trim()).join('; ');
  const msg = detalle || c.error_description || c.msg || c.error || `SUNAT respondió ${status}`;
  return { msg, cod: c.errors?.[0]?.codError ?? c.cod ?? String(status) };
}

async function pedir(url: string, init: RequestInit): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(ESPERA_MS) });
  } catch {
    throw new ErrorSunat('No se pudo conectar con SUNAT. Intenta de nuevo en unos minutos.', 'RED');
  }
  const texto = await r.text();
  let cuerpo: unknown = null;
  try {
    cuerpo = texto ? JSON.parse(texto) : null;
  } catch {
    cuerpo = { msg: texto.slice(0, 200) };
  }
  if (!r.ok) {
    const { msg, cod } = mensajeDe(cuerpo, r.status);
    throw new ErrorSunat(msg, cod);
  }
  return cuerpo;
}

export async function obtenerToken(c: CredencialesGre, renovar = false): Promise<string> {
  const clave = `${c.ruc}|${c.clientId}|${c.usuarioSol}`;
  const guardado = tokens.get(clave);
  if (!renovar && guardado && guardado.vence > Date.now()) return guardado.token;

  const cuerpo = new URLSearchParams({
    grant_type: 'password',
    scope: SCOPE,
    client_id: c.clientId,
    client_secret: c.clientSecret,
    username: `${c.ruc}${c.usuarioSol}`,
    password: c.claveSol,
  });
  let r: { access_token?: string; expires_in?: number };
  try {
    r = (await pedir(`${AUTH}/clientessol/${encodeURIComponent(c.clientId)}/oauth2/token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: cuerpo.toString(),
    })) as typeof r;
  } catch (e) {
    if (e instanceof ErrorSunat && e.codigo !== 'RED') {
      throw new ErrorSunat(`SUNAT no aceptó las credenciales: ${e.message}. Revisa el client_id, el client_secret, el usuario SOL y su clave.`, e.codigo);
    }
    throw e;
  }
  if (!r?.access_token) throw new ErrorSunat('SUNAT no devolvió el token de acceso');
  const segundos = Number(r.expires_in) > 0 ? Number(r.expires_in) : 3600;
  tokens.set(clave, { token: r.access_token, vence: Date.now() + (segundos - 120) * 1000 });
  return r.access_token;
}

export function olvidarToken(c: Pick<CredencialesGre, 'ruc' | 'clientId' | 'usuarioSol'>) {
  tokens.delete(`${c.ruc}|${c.clientId}|${c.usuarioSol}`);
}

/** Comprime el XML como lo pide SUNAT: <nombre>.zip con <nombre>.xml dentro. */
export async function empaquetar(nombre: string, xml: string): Promise<{ zipBase64: string; hashZip: string }> {
  const zip = new JSZip();
  zip.file(`${nombre}.xml`, xml, { date: new Date('2020-01-01T00:00:00Z') });
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { zipBase64: buf.toString('base64'), hashZip: createHash('sha256').update(buf).digest('hex') };
}

export async function enviarGuia(c: CredencialesGre, nombre: string, xml: string): Promise<{ ticket: string; recibido: string }> {
  const { zipBase64, hashZip } = await empaquetar(nombre, xml);
  const cuerpo = JSON.stringify({ archivo: { nomArchivo: `${nombre}.zip`, arcGreZip: zipBase64, hashZip } });
  const enviar = async (token: string) =>
    (await pedir(`${API}/contribuyente/gem/comprobantes/${encodeURIComponent(nombre)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` },
      body: cuerpo,
    })) as { numTicket?: string; fecRecepcion?: string };

  let r: { numTicket?: string; fecRecepcion?: string };
  try {
    r = await enviar(await obtenerToken(c));
  } catch (e) {
    // Token vencido o revocado: se pide uno nuevo una sola vez
    if (e instanceof ErrorSunat && e.codigo === '401') r = await enviar(await obtenerToken(c, true));
    else throw e;
  }
  if (!r?.numTicket) throw new ErrorSunat('SUNAT no devolvió el número de ticket');
  return { ticket: r.numTicket, recibido: r.fecRecepcion ?? '' };
}

export interface EstadoTicket {
  /** '0' correcto, '98' en proceso, '99' con errores. */
  codigo: string;
  cdrZipBase64: string;
  error: string;
  codigoError: string;
}

export async function consultarTicket(c: CredencialesGre, ticket: string): Promise<EstadoTicket> {
  const consultar = async (token: string) =>
    (await pedir(`${API}/contribuyente/gem/comprobantes/envios/${encodeURIComponent(ticket)}`, {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    })) as { codRespuesta?: string; arcCdr?: string; error?: { numError?: string; desError?: string } };
  let r: Awaited<ReturnType<typeof consultar>>;
  try {
    r = await consultar(await obtenerToken(c));
  } catch (e) {
    if (e instanceof ErrorSunat && e.codigo === '401') r = await consultar(await obtenerToken(c, true));
    else throw e;
  }
  return {
    codigo: String(r?.codRespuesta ?? ''),
    cdrZipBase64: r?.arcCdr ?? '',
    error: r?.error?.desError ?? '',
    codigoError: r?.error?.numError ?? '',
  };
}
