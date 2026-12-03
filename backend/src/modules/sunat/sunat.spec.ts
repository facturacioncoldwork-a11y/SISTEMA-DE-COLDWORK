import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import forge from 'node-forge';
import { DOMParser } from '@xmldom/xmldom';
import { leerCdr } from './cdr.js';
import { leerPfx } from './certificado.js';
import { cifrar, descifrar } from './cifrado.js';
import { firmarXml, verificarFirma } from './firma.js';
import { empaquetar } from './gre-api.js';
import { construirXmlGuia, type GuiaParaXml } from './gre-xml.js';
import { ahoraLima } from './sunat.module.js';

/** Certificado de prueba autofirmado (.pfx en base64), como el que emite una entidad acreditada. */
function pfxDePrueba(ruc: string, clave: string, vence = new Date(Date.now() + 365 * 86400_000)) {
  const llaves = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = llaves.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 86400_000);
  cert.validity.notAfter = vence;
  const sujeto = [
    { name: 'commonName', value: 'EMPRESA DE PRUEBA SAC' },
    { shortName: 'OU', value: `RUC ${ruc}` },
  ];
  cert.setSubject(sujeto);
  cert.setIssuer(sujeto);
  cert.sign(llaves.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(llaves.privateKey, [cert], clave, { algorithm: '3des' });
  return forge.util.encode64(forge.asn1.toDer(p12).getBytes());
}

const RUC = '20123456789';

function guia(extra: Partial<GuiaParaXml> = {}): GuiaParaXml {
  return {
    emisor: { ruc: RUC, razonSocial: 'EMPRESA DE PRUEBA S.A.C.' },
    serie: 'T001',
    numero: 15,
    fechaEmision: '2026-12-02',
    horaEmision: '10:15:00',
    fechaTraslado: '2026-12-03',
    motivo: '01',
    modalidad: '02',
    vehiculoM1l: false,
    peso: 125.5,
    unidadPeso: 'KGM',
    bultos: 3,
    destinatario: { tipoDoc: '6', numero: '20555555551', nombre: 'Cliente & Hijos <SAC>' },
    partida: { ubigeo: '150101', direccion: 'Av. Los Frutales 123, Lima' },
    llegada: { ubigeo: '150140', direccion: 'Calle Las Begonias 456, Santiago de Surco' },
    vehiculo: { placa: 'ABC123' },
    conductor: { tipoDoc: '1', numero: '45678912', nombres: 'Juan', apellidos: 'Pérez Díaz', licencia: 'Q45678912' },
    items: [
      { descripcion: 'Compresor scroll 5 HP', cantidad: 1, unidad: 'NIU', codigo: 'CMP-5' },
      { descripcion: 'Refrigerante R-404A (balón 10.9 kg)', cantidad: 2, unidad: 'NIU' },
    ],
    documentoRel: { tipo: '01', numero: 'F001-123' },
    ...extra,
  };
}

const dom = (xml: string) => new DOMParser().parseFromString(xml, 'text/xml');

describe('Guía de remisión electrónica (SUNAT)', () => {
  const pfx = pfxDePrueba(RUC, 'secreta');

  it('lee el certificado .pfx: titular, RUC y vencimiento', () => {
    const c = leerPfx(pfx, 'secreta');
    expect(c.titular).toBe('EMPRESA DE PRUEBA SAC');
    expect(c.ruc).toBe(RUC);
    expect(c.vence > ahoraLima().fecha).toBe(true);
    expect(c.clavePem).toContain('PRIVATE KEY');
  });

  it('rechaza el certificado con contraseña equivocada', () => {
    expect(() => leerPfx(pfx, 'otra')).toThrow(/contraseña/);
  });

  it('arma el XML UBL 2.1 con transporte privado, escapando caracteres especiales', () => {
    const xml = construirXmlGuia(guia());
    const d = dom(xml);
    expect(d.documentElement.localName).toBe('DespatchAdvice');
    const t = (n: string) => d.getElementsByTagName(n)[0]?.textContent;
    expect(t('cbc:ID')).toBe('T001-15');
    expect(t('cbc:DespatchAdviceTypeCode')).toBe('09');
    expect(t('cbc:HandlingCode')).toBe('01');
    expect(t('cbc:TransportModeCode')).toBe('02');
    expect(t('cbc:GrossWeightMeasure')).toBe('125.500');
    expect(xml).toContain('Cliente &amp; Hijos &lt;SAC&gt;');
    expect(d.getElementsByTagName('cac:DriverPerson')).toHaveLength(1);
    expect(d.getElementsByTagName('cac:TransportEquipment')[0]?.textContent).toBe('ABC123');
    expect(d.getElementsByTagName('cac:CarrierParty')).toHaveLength(0);
    expect(d.getElementsByTagName('cac:DespatchLine')).toHaveLength(2);
  });

  it('transporte público: va el transportista y no el conductor ni la placa', () => {
    const d = dom(construirXmlGuia(guia({ modalidad: '01', transportista: { ruc: '20600000001', nombre: 'Transportes SAC', mtc: '1234567' } })));
    expect(d.getElementsByTagName('cac:CarrierParty')).toHaveLength(1);
    expect(d.getElementsByTagName('cbc:CompanyID')[0]?.textContent).toBe('1234567');
    expect(d.getElementsByTagName('cac:DriverPerson')).toHaveLength(0);
    expect(d.getElementsByTagName('cac:TransportEquipment')).toHaveLength(0);
  });

  it('vehículo M1 o L: indicador sin placa ni conductor', () => {
    const xml = construirXmlGuia(guia({ vehiculoM1l: true }));
    expect(xml).toContain('SUNAT_Envio_IndicadorTrasladoVehiculoM1L');
    expect(xml).not.toContain('DriverPerson');
  });

  it('firma el XML (dentro de ExtensionContent) y la firma se verifica', () => {
    const c = leerPfx(pfx, 'secreta');
    const { xml, hash } = firmarXml(construirXmlGuia(guia()), c.clavePem, c.certPem);
    expect(hash.length).toBeGreaterThan(20);
    expect(xml).toMatch(/<ext:ExtensionContent><ds:Signature[^>]*Id="SignatureCW"/);
    expect(xml).toContain('<ds:X509Certificate>');
    expect(verificarFirma(xml, c.certPem)).toBe(true);
    // Cualquier cambio después de firmar invalida la firma
    expect(verificarFirma(xml.replace('125.500', '999.000'), c.certPem)).toBe(false);
  });

  it('empaqueta el zip como lo pide SUNAT, con su hash SHA-256', async () => {
    const { zipBase64, hashZip } = await empaquetar(`${RUC}-09-T001-15`, '<a/>');
    const buf = Buffer.from(zipBase64, 'base64');
    expect(hashZip).toBe(createHash('sha256').update(buf).digest('hex'));
    const zip = await JSZip.loadAsync(buf);
    expect(Object.keys(zip.files)).toEqual([`${RUC}-09-T001-15.xml`]);
  });

  it('lee la constancia (CDR) aceptada y rechazada', async () => {
    const cdr = async (codigo: string, desc: string) => {
      const z = new JSZip();
      z.file(
        `R-${RUC}-09-T001-15.xml`,
        `<?xml version="1.0"?><ar:ApplicationResponse xmlns:ar="urn:x" xmlns:cbc="urn:c" xmlns:cac="urn:a"><cbc:Note>4287 - Observación de prueba</cbc:Note>` +
          `<cac:DocumentResponse><cac:Response><cbc:ResponseCode>${codigo}</cbc:ResponseCode><cbc:Description>${desc}</cbc:Description></cac:Response>` +
          `<cac:DocumentReference><cbc:DocumentDescription>https://e-consulta.sunat.gob.pe/cl-ti-itconsvalicpe/ConsultaValidezCpe?x=1&amp;y=2</cbc:DocumentDescription></cac:DocumentReference></cac:DocumentResponse></ar:ApplicationResponse>`,
      );
      return (await z.generateAsync({ type: 'nodebuffer' })).toString('base64');
    };
    const ok = await leerCdr(await cdr('0', 'La Guia numero T001-15, ha sido aceptada'));
    expect(ok.aceptada).toBe(true);
    expect(ok.descripcion).toContain('aceptada');
    expect(ok.observaciones).toEqual(['4287 - Observación de prueba']);
    expect(ok.enlace).toBe('https://e-consulta.sunat.gob.pe/cl-ti-itconsvalicpe/ConsultaValidezCpe?x=1&y=2');
    const mal = await leerCdr(await cdr('2800', 'El dato ingresado no cumple el formato'));
    expect(mal.aceptada).toBe(false);
    expect(mal.codigo).toBe('2800');
  });

  it('cifra y descifra las credenciales solo para la misma empresa', () => {
    const secreto = cifrar('{"claveSol":"x"}', 'clave-del-servidor-de-al-menos-32-caracteres', 'empresa-a');
    expect(secreto.startsWith('v1.')).toBe(true);
    expect(secreto).not.toContain('claveSol');
    expect(descifrar(secreto, 'clave-del-servidor-de-al-menos-32-caracteres', 'empresa-a')).toBe('{"claveSol":"x"}');
    expect(() => descifrar(secreto, 'clave-del-servidor-de-al-menos-32-caracteres', 'empresa-b')).toThrow();
    expect(() => descifrar(secreto, 'otra-clave-del-servidor-de-32-caracteres!!', 'empresa-a')).toThrow();
  });

  it('fecha y hora de Lima', () => {
    expect(ahoraLima(new Date('2026-12-03T03:30:00Z'))).toEqual({ fecha: '2026-12-02', hora: '22:30:00' });
  });
});
