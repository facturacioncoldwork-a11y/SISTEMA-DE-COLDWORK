import forge from 'node-forge';
import { DOMParser } from '@xmldom/xmldom';
import { leerCdr } from './cdr.js';
import { leerPfx } from './certificado.js';
import { construirXmlBaja, construirXmlCpe, enteroEnLetras, idBaja, montoEnLetras, type CpeParaXml } from './cpe-xml.js';
import { consultarResumen, credencialesBeta, enviarComprobante, enviarResumen, FallaSunat } from './cpe-soap.js';
import { calcularItem } from './cpe-calculo.js';
import { firmarXml, verificarFirma } from './firma.js';

function pfxDePrueba(ruc: string, clave: string) {
  const llaves = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = llaves.publicKey;
  cert.serialNumber = '02';
  cert.validity.notBefore = new Date(Date.now() - 86400_000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 86400_000);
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

const RUC = '20000000001';
const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const dom = (xml: string) => new DOMParser().parseFromString(xml, 'text/xml');

function factura(extra: Partial<CpeParaXml> = {}): CpeParaXml {
  const items = [
    calcularItem({ descripcion: 'Mantenimiento preventivo de cámara frigorífica', unidad: 'ZZ', cantidad: 1, valorUnitario: 850, afectacion: '10' }),
    calcularItem({ descripcion: 'Refrigerante R-404A & accesorios <kit>', unidad: 'NIU', cantidad: 2, valorUnitario: 125.5, afectacion: '10', codigo: 'R404' }),
  ];
  const gravada = items.reduce((s, i) => s + i.valorVenta, 0);
  const igv = Math.round(gravada * 18) / 100;
  return {
    emisor: { ruc: RUC, razonSocial: 'EMPRESA DE PRUEBA S.A.C.', direccion: 'Av. Principal 123, Lima' },
    tipo: '01',
    serie: 'F001',
    numero: 1,
    fechaEmision: hoy(),
    horaEmision: '10:30:00',
    moneda: 'PEN',
    cliente: { tipoDoc: '6', numero: '20131312955', nombre: 'SUPERINTENDENCIA NACIONAL DE ADUANAS Y DE ADMINISTRACION TRIBUTARIA' },
    items,
    totalGravada: gravada,
    totalExonerada: 0,
    totalInafecta: 0,
    igv,
    total: Math.round((gravada + igv) * 100) / 100,
    formaPago: 'contado',
    cuotas: [],
    ...extra,
  };
}

describe('Comprobantes electrónicos: cálculo y letras', () => {
  it('calcula el ítem gravado: valor de venta, IGV y precio con IGV', () => {
    const it = calcularItem({ descripcion: 'x', unidad: 'NIU', cantidad: 3, valorUnitario: 33.333333, afectacion: '10' });
    expect(it.valorVenta).toBe(100);
    expect(it.igv).toBe(18);
    expect(it.precioUnitario).toBeCloseTo(39.333333, 6);
  });

  it('exonerado e inafecto no llevan IGV', () => {
    expect(calcularItem({ descripcion: 'x', unidad: 'NIU', cantidad: 2, valorUnitario: 10, afectacion: '20' }).igv).toBe(0);
    expect(calcularItem({ descripcion: 'x', unidad: 'NIU', cantidad: 2, valorUnitario: 10, afectacion: '30' }).precioUnitario).toBe(10);
  });

  it('escribe montos en letras', () => {
    expect(montoEnLetras(118, 'PEN')).toBe('CIENTO DIECIOCHO CON 00/100 SOLES');
    expect(montoEnLetras(1250.5, 'USD')).toBe('MIL DOSCIENTOS CINCUENTA CON 50/100 DÓLARES AMERICANOS');
    expect(enteroEnLetras(21000)).toBe('VEINTIÚN MIL');
    expect(enteroEnLetras(31_001_100)).toBe('TREINTA Y UN MILLONES MIL CIEN');
    expect(enteroEnLetras(100)).toBe('CIEN');
    expect(enteroEnLetras(101_000)).toBe('CIENTO UN MIL');
    expect(enteroEnLetras(1_000_000)).toBe('UN MILLÓN');
  });
});

describe('Comprobantes electrónicos: XML UBL 2.1', () => {
  const pfx = pfxDePrueba(RUC, 'clave');
  const cert = leerPfx(pfx, 'clave');

  it('factura: estructura, totales, forma de pago y firma válida', () => {
    const { xml, hash } = firmarXml(construirXmlCpe(factura()), cert.clavePem, cert.certPem);
    const doc = dom(xml);
    expect(doc.documentElement?.localName).toBe('Invoice');
    expect(xml).toContain('<cbc:ID>F001-1</cbc:ID>');
    expect(xml).toContain('listID="0101"');
    expect(xml).toContain('<cbc:PaymentMeansID>Contado</cbc:PaymentMeansID>');
    expect(xml).toContain('&amp; accesorios &lt;kit&gt;');
    expect(xml).toContain('<cbc:PayableAmount currencyID="PEN">1299.18</cbc:PayableAmount>');
    expect(hash.length).toBeGreaterThan(20);
    expect(verificarFirma(xml, cert.certPem)).toBe(true);
  });

  it('factura al crédito con detracción: cuotas, cuenta del Banco de la Nación y operación 1001', () => {
    const f = factura({
      formaPago: 'credito',
      detraccion: { codigo: '020', porcentaje: 12, monto: 156, cuenta: '00-000-123456' },
      cuotas: [{ monto: 1143.18, fecha: '2027-01-15' }],
      fechaVencimiento: '2027-01-15',
    });
    const xml = construirXmlCpe(f);
    expect(xml).toContain('listID="1001"');
    expect(xml).toContain('<cbc:PaymentMeansID>020</cbc:PaymentMeansID>');
    expect(xml).toContain('<cbc:PaymentMeansID>Credito</cbc:PaymentMeansID><cbc:Amount currencyID="PEN">1143.18</cbc:Amount>');
    expect(xml).toContain('<cbc:PaymentMeansID>Cuota001</cbc:PaymentMeansID>');
    expect(xml).toContain('languageLocaleID="2006"');
    expect(xml).toContain('<cbc:DueDate>2027-01-15</cbc:DueDate>');
  });

  it('nota de crédito: referencia, motivo y líneas acreditadas', () => {
    const xml = construirXmlCpe(factura({ tipo: '07', numero: 3, referencia: { tipo: '01', serie: 'F001', numero: 1 }, motivoCodigo: '01', motivoTexto: 'Anulación de la operación' }));
    expect(dom(xml).documentElement?.localName).toBe('CreditNote');
    expect(xml).toContain('<cbc:ReferenceID>F001-1</cbc:ReferenceID>');
    expect(xml).toContain('<cac:CreditNoteLine>');
    expect(xml).not.toContain('FormaPago');
  });

  it('nota de débito usa RequestedMonetaryTotal', () => {
    const xml = construirXmlCpe(factura({ tipo: '08', referencia: { tipo: '01', serie: 'F001', numero: 1 }, motivoCodigo: '01', motivoTexto: 'Intereses' }));
    expect(xml).toContain('<cac:RequestedMonetaryTotal>');
    expect(xml).toContain('<cac:DebitNoteLine>');
  });

  it('baja: comunicación (RA) y resumen diario con estado 3 (RC)', () => {
    const base = {
      emisor: { ruc: RUC, razonSocial: 'EMPRESA' },
      fecha: '2026-12-06',
      correlativo: 2,
      fechaReferencia: '2026-12-05',
      motivo: 'Error en el monto',
      comprobante: { tipo: '01' as const, serie: 'F001', numero: 7, moneda: 'PEN' as const, cliente: { tipoDoc: '6', numero: '20131312955' }, totalGravada: 100, totalExonerada: 0, totalInafecta: 0, igv: 18, total: 118 },
    };
    expect(idBaja({ tipo: 'RA', fecha: '2026-12-06', correlativo: 2 })).toBe('RA-20261206-2');
    const ra = construirXmlBaja({ ...base, tipo: 'RA' });
    expect(ra).toContain('<sac:DocumentNumberID>7</sac:DocumentNumberID>');
    const rc = construirXmlBaja({ ...base, tipo: 'RC', comprobante: { ...base.comprobante, tipo: '03', serie: 'B001' } });
    expect(rc).toContain('<cbc:ConditionCode>3</cbc:ConditionCode>');
    expect(rc).toContain('<cbc:CustomizationID>1.1</cbc:CustomizationID>');
  });
});

/**
 * Envío real al ambiente de PRUEBAS (beta) de SUNAT: no tiene valor legal.
 * Se activa con SUNAT_BETA=1 (necesita internet).
 */
describe.runIf(process.env['SUNAT_BETA'] === '1')('SUNAT beta (envío real de prueba)', () => {
  const pfx = pfxDePrueba(RUC, 'clave');
  const cert = leerPfx(pfx, 'clave');
  const cred = credencialesBeta(RUC);
  const numero = Math.floor(Date.now() / 1000) % 9_000_000;

  async function enviar(c: CpeParaXml) {
    const { xml } = firmarXml(construirXmlCpe(c), cert.clavePem, cert.certPem);
    try {
      return await leerCdr(await enviarComprobante(cred, `${RUC}-${c.tipo}-${c.serie}-${c.numero}`, xml));
    } catch (e) {
      if (e instanceof FallaSunat) throw new Error(`SUNAT ${e.codigo}: ${e.message}`);
      throw e;
    }
  }

  it('acepta una factura al contado', async () => {
    const cdr = await enviar(factura({ numero }));
    expect(cdr.codigo, cdr.descripcion).toBe('0');
    expect(cdr.aceptada).toBe(true);
  }, 60_000);

  it('acepta una factura al crédito con detracción', async () => {
    const cdr = await enviar(
      factura({
        numero: numero + 1,
        formaPago: 'credito',
        detraccion: { codigo: '020', porcentaje: 12, monto: 156, cuenta: '00-000-123456' },
        cuotas: [{ monto: 1143.18, fecha: '2027-03-15' }],
        fechaVencimiento: '2027-03-15',
      }),
    );
    expect(cdr.aceptada, `${cdr.codigo} ${cdr.descripcion}`).toBe(true);
  }, 60_000);

  it('acepta una boleta y una nota de crédito', async () => {
    const boleta = await enviar(factura({ tipo: '03', serie: 'B001', numero, cliente: { tipoDoc: '1', numero: '12345678', nombre: 'CLIENTE DE PRUEBA' } }));
    expect(boleta.aceptada, `${boleta.codigo} ${boleta.descripcion}`).toBe(true);
    const nc = await enviar(factura({ tipo: '07', numero, referencia: { tipo: '01', serie: 'F001', numero }, motivoCodigo: '01', motivoTexto: 'Anulación de la operación' }));
    expect(nc.aceptada, `${nc.codigo} ${nc.descripcion}`).toBe(true);
  }, 60_000);

  it('recibe una comunicación de baja y devuelve su ticket', async () => {
    const b = {
      emisor: { ruc: RUC, razonSocial: 'EMPRESA DE PRUEBA S.A.C.' },
      tipo: 'RA' as const,
      fecha: hoy(),
      correlativo: (numero % 900) + 1,
      fechaReferencia: hoy(),
      motivo: 'Error en el monto',
      comprobante: { tipo: '01' as const, serie: 'F001', numero, moneda: 'PEN' as const, cliente: { tipoDoc: '6', numero: '20131312955' }, totalGravada: 1101, totalExonerada: 0, totalInafecta: 0, igv: 198.18, total: 1299.18 },
    };
    const { xml } = firmarXml(construirXmlBaja(b), cert.clavePem, cert.certPem);
    const ticket = await enviarResumen(cred, `${RUC}-${idBaja(b)}`, xml);
    expect(ticket).toMatch(/\d+/);
    await new Promise((r) => setTimeout(r, 3000));
    const estado = await consultarResumen(cred, ticket);
    expect(['0', '98', '99']).toContain(estado.codigo);
  }, 60_000);
});
