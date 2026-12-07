/**
 * Servicio web SOAP de SUNAT para comprobantes de pago electrónicos (SEE - Del contribuyente).
 *  · sendBill: factura, boleta y notas → responde al instante con la constancia (CDR) en un zip.
 *  · sendSummary: comunicación de baja (RA) y resumen diario (RC) → devuelve un ticket.
 *  · getStatus(ticket): 0 = procesado (trae CDR), 98 = en proceso, 99 = procesado con errores.
 * Autenticación WS-Security: usuario = RUC + usuario secundario SOL, contraseña = su clave SOL.
 * SUNAT tiene un ambiente de pruebas (beta) con el usuario MODDATOS / moddatos.
 */
import { empaquetar, ErrorSunat } from './gre-api.js';
import { escaparXml } from './gre-xml.js';

export const URL_PRODUCCION = 'https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService';
export const URL_BETA = 'https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService';
const ESPERA_MS = 45_000;

export interface CredencialesCpe {
  ruc: string;
  usuarioSol: string;
  claveSol: string;
  /** true = ambiente de pruebas (beta) de SUNAT. */
  beta?: boolean;
}

/** Credenciales del ambiente beta de SUNAT (públicas, solo para pruebas). */
export const credencialesBeta = (ruc: string): CredencialesCpe => ({ ruc, usuarioSol: 'MODDATOS', claveSol: 'moddatos', beta: true });

/** Error que SUNAT devuelve como SOAP Fault, con su código (0100-1999 excepción, 2000-3999 rechazo). */
export class FallaSunat extends ErrorSunat {
  /** true si SUNAT rechazó el comprobante (no se reenvía igual). */
  get rechazo(): boolean {
    const n = Number(this.codigo);
    return n >= 2000 && n < 4000;
  }
}

const texto = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();

const etiqueta = (xml: string, nombre: string) => {
  const r = new RegExp(`<(?:[\\w-]+:)?${nombre}[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${nombre}>`).exec(xml);
  return r ? texto(r[1] ?? '') : '';
};

function sobre(c: CredencialesCpe, cuerpo: string): string {
  return (
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ser="http://service.sunat.gob.pe" ' +
    'xmlns:wsse="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">' +
    '<soapenv:Header><wsse:Security><wsse:UsernameToken>' +
    `<wsse:Username>${escaparXml(c.ruc + c.usuarioSol)}</wsse:Username><wsse:Password>${escaparXml(c.claveSol)}</wsse:Password>` +
    '</wsse:UsernameToken></wsse:Security></soapenv:Header>' +
    `<soapenv:Body>${cuerpo}</soapenv:Body></soapenv:Envelope>`
  );
}

/** Mensajes más claros para los errores frecuentes. */
const CLAROS: Record<string, string> = {
  '0102': 'SUNAT no aceptó el usuario o la clave SOL. Revisa el usuario secundario y su clave en Configuración → Conexión con SUNAT.',
  '0103': 'El usuario SOL no está activo en SUNAT.',
  '0104': 'El usuario SOL no tiene permiso para emitir comprobantes electrónicos. Dale el perfil de facturación en SUNAT Operaciones en Línea.',
  '0109': 'El servicio de SUNAT no está disponible. Intenta en unos minutos.',
  '0111': 'El usuario SOL no tiene el perfil para enviar comprobantes. Dale el perfil de facturación en SUNAT Operaciones en Línea.',
  '0130': 'SUNAT no está disponible en este momento. Intenta en unos minutos.',
  '0200': 'SUNAT no pudo procesar el envío. Intenta de nuevo.',
};

async function llamar(c: CredencialesCpe, cuerpo: string): Promise<string> {
  let r: Response | null = null;
  let xml = '';
  // La pasarela de SUNAT responde 401/429/5xx sin SOAP cuando recibe envíos muy seguidos: se reintenta
  for (const espera of [0, 2500, 6000]) {
    if (espera) await new Promise((ok) => setTimeout(ok, espera));
    try {
      r = await fetch(c.beta ? URL_BETA : URL_PRODUCCION, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: '' },
        body: sobre(c, cuerpo),
        signal: AbortSignal.timeout(ESPERA_MS),
      });
    } catch {
      throw new ErrorSunat('No se pudo conectar con SUNAT. Intenta de nuevo en unos minutos.', 'RED');
    }
    xml = await r.text();
    const pasarela = (r.status === 401 || r.status === 429 || r.status >= 500) && !/<(?:[\w-]+:)?Fault[\s>]/.test(xml);
    if (!pasarela) break;
  }
  if (!r) throw new ErrorSunat('No se pudo conectar con SUNAT.', 'RED');
  if (/<(?:[\w-]+:)?Fault[\s>]/.test(xml)) {
    const codigoFalla = etiqueta(xml, 'faultcode');
    const mensaje = etiqueta(xml, 'faultstring') || etiqueta(xml, 'message');
    const codigo = /(\d{4})/.exec(codigoFalla)?.[1] ?? /^(\d{4})$/.exec(mensaje)?.[1] ?? /(\d{4})/.exec(mensaje)?.[1] ?? '';
    const detalle = mensaje && !/^\d{4}$/.test(mensaje) ? mensaje : '';
    throw new FallaSunat(CLAROS[codigo] ?? (detalle || `SUNAT respondió con el error ${codigo || r.status}`), codigo);
  }
  if (!r.ok) {
    const detalle = etiqueta(xml, 'message') || etiqueta(xml, 'title') || xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    throw new ErrorSunat(`SUNAT respondió ${r.status}${detalle ? `: ${detalle}` : ''}`, String(r.status));
  }
  return xml;
}

/** Envía factura, boleta o nota. Devuelve el zip de la constancia (CDR) en base64. */
export async function enviarComprobante(c: CredencialesCpe, nombre: string, xml: string): Promise<string> {
  const { zipBase64 } = await empaquetar(nombre, xml);
  const resp = await llamar(c, `<ser:sendBill><fileName>${escaparXml(nombre)}.zip</fileName><contentFile>${zipBase64}</contentFile></ser:sendBill>`);
  const cdr = etiqueta(resp, 'applicationResponse');
  if (!cdr) throw new ErrorSunat('SUNAT no devolvió la constancia de recepción');
  return cdr;
}

/** Envía una comunicación de baja o un resumen diario. Devuelve el ticket. */
export async function enviarResumen(c: CredencialesCpe, nombre: string, xml: string): Promise<string> {
  const { zipBase64 } = await empaquetar(nombre, xml);
  const resp = await llamar(c, `<ser:sendSummary><fileName>${escaparXml(nombre)}.zip</fileName><contentFile>${zipBase64}</contentFile></ser:sendSummary>`);
  const ticket = etiqueta(resp, 'ticket');
  if (!ticket) throw new ErrorSunat('SUNAT no devolvió el número de ticket');
  return ticket;
}

export interface EstadoResumen {
  /** '0' procesado, '98' en proceso, '99' con errores. */
  codigo: string;
  cdrZipBase64: string;
}

export async function consultarResumen(c: CredencialesCpe, ticket: string): Promise<EstadoResumen> {
  const resp = await llamar(c, `<ser:getStatus><ticket>${escaparXml(ticket)}</ticket></ser:getStatus>`);
  return { codigo: etiqueta(resp, 'statusCode'), cdrZipBase64: etiqueta(resp, 'content') };
}

/**
 * Comprueba el usuario y la clave SOL sin emitir nada: consulta un ticket que no existe.
 * Si SUNAT responde "usuario o clave incorrectos" las credenciales no sirven; cualquier otra respuesta, sí.
 */
export async function probarCredencialesCpe(c: CredencialesCpe): Promise<void> {
  try {
    await consultarResumen(c, '0000000000000');
  } catch (e) {
    if (e instanceof FallaSunat && ['0102', '0103', '0104', '0111'].includes(e.codigo)) throw e;
    if (e instanceof ErrorSunat && e.codigo === 'RED') throw e;
  }
}
