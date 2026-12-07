/**
 * XML UBL 2.1 de los comprobantes de pago electrónicos de SUNAT:
 * factura (01) y boleta (03) → Invoice, nota de crédito (07) → CreditNote, nota de débito (08) → DebitNote.
 * Y los envíos de baja: comunicación de baja (RA, VoidedDocuments) y resumen diario (RC, SummaryDocuments).
 * La firma (ds:Signature) se agrega luego dentro de ext:ExtensionContent.
 */
import { escaparXml, ID_FIRMA } from './gre-xml.js';

export type TipoCpe = '01' | '03' | '07' | '08';
export type Afectacion = '10' | '20' | '30';

export interface ItemCpe {
  descripcion: string;
  codigo?: string;
  unidad: string;
  cantidad: number;
  /** Sin IGV. */
  valorUnitario: number;
  /** Con IGV (si es gravado). */
  precioUnitario: number;
  afectacion: Afectacion;
  valorVenta: number;
  igv: number;
}

export interface CpeParaXml {
  emisor: { ruc: string; razonSocial: string; nombreComercial?: string; direccion?: string };
  tipo: TipoCpe;
  serie: string;
  numero: number;
  fechaEmision: string;
  horaEmision: string;
  fechaVencimiento?: string | null;
  moneda: 'PEN' | 'USD';
  cliente: { tipoDoc: string; numero: string; nombre: string; direccion?: string };
  items: ItemCpe[];
  totalGravada: number;
  totalExonerada: number;
  totalInafecta: number;
  igv: number;
  total: number;
  formaPago: 'contado' | 'credito';
  cuotas: { monto: number; fecha: string }[];
  detraccion?: { codigo: string; porcentaje: number; monto: number; cuenta: string } | null;
  referencia?: { tipo: string; serie: string; numero: number } | null;
  motivoCodigo?: string;
  motivoTexto?: string;
  observaciones?: string;
}

const x = (s: string | number) => escaparXml(String(s).trim());
const m = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
/** Cantidades y precios unitarios: hasta 10 decimales, sin ceros de más. */
const d = (n: number) => Number(n.toFixed(10)).toString();

const NS_COMUNES =
  'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" ' +
  'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" ' +
  'xmlns:ds="http://www.w3.org/2000/09/xmldsig#" ' +
  'xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"';
const EXTENSIONES = '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>';
const CAT06 = 'schemeName="Documento de Identidad" schemeAgencyName="PE:SUNAT" schemeURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo06"';

/** Tributos (catálogo 05) por afectación del IGV (catálogo 07). */
const TRIBUTO: Record<Afectacion, { id: string; nombre: string; codigo: string }> = {
  '10': { id: '1000', nombre: 'IGV', codigo: 'VAT' },
  '20': { id: '9997', nombre: 'EXO', codigo: 'VAT' },
  '30': { id: '9998', nombre: 'INA', codigo: 'FRE' },
};

function esquemaTributo(a: Afectacion): string {
  const t = TRIBUTO[a];
  return (
    `<cac:TaxScheme><cbc:ID schemeName="Codigo de tributos" schemeAgencyName="PE:SUNAT" schemeURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo05">${t.id}</cbc:ID>` +
    `<cbc:Name>${t.nombre}</cbc:Name><cbc:TaxTypeCode>${t.codigo}</cbc:TaxTypeCode></cac:TaxScheme>`
  );
}

function firma(ruc: string, razonSocial: string): string {
  return (
    `<cac:Signature><cbc:ID>${x(ID_FIRMA)}</cbc:ID><cac:SignatoryParty><cac:PartyIdentification><cbc:ID>${x(ruc)}</cbc:ID></cac:PartyIdentification>` +
    `<cac:PartyName><cbc:Name>${x(razonSocial)}</cbc:Name></cac:PartyName></cac:SignatoryParty>` +
    `<cac:DigitalSignatureAttachment><cac:ExternalReference><cbc:URI>#${x(ID_FIRMA)}</cbc:URI></cac:ExternalReference></cac:DigitalSignatureAttachment></cac:Signature>`
  );
}

function emisor(c: CpeParaXml): string {
  const e = c.emisor;
  const comercial = e.nombreComercial?.trim() ? `<cac:PartyName><cbc:Name>${x(e.nombreComercial)}</cbc:Name></cac:PartyName>` : '';
  const linea = e.direccion?.trim() ? `<cac:AddressLine><cbc:Line>${x(e.direccion)}</cbc:Line></cac:AddressLine>` : '';
  return (
    `<cac:AccountingSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="6" ${CAT06}>${x(e.ruc)}</cbc:ID></cac:PartyIdentification>` +
    comercial +
    `<cac:PartyLegalEntity><cbc:RegistrationName>${x(e.razonSocial)}</cbc:RegistrationName>` +
    `<cac:RegistrationAddress><cbc:AddressTypeCode listAgencyName="PE:SUNAT" listName="Establecimientos anexos">0000</cbc:AddressTypeCode>` +
    `${linea}<cac:Country><cbc:IdentificationCode listID="ISO 3166-1" listAgencyName="United Nations Economic Commission for Europe" listName="Country">PE</cbc:IdentificationCode></cac:Country>` +
    `</cac:RegistrationAddress></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>`
  );
}

function cliente(c: CpeParaXml): string {
  const cl = c.cliente;
  const dir = cl.direccion?.trim() ? `<cac:RegistrationAddress><cac:AddressLine><cbc:Line>${x(cl.direccion)}</cbc:Line></cac:AddressLine></cac:RegistrationAddress>` : '';
  return (
    `<cac:AccountingCustomerParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="${x(cl.tipoDoc)}" ${CAT06}>${x(cl.numero)}</cbc:ID></cac:PartyIdentification>` +
    `<cac:PartyLegalEntity><cbc:RegistrationName>${x(cl.nombre)}</cbc:RegistrationName>${dir}</cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>`
  );
}

function totalTributos(c: CpeParaXml): string {
  const mon = c.moneda;
  const sub = (base: number, impuesto: number, a: Afectacion) =>
    `<cac:TaxSubtotal><cbc:TaxableAmount currencyID="${mon}">${m(base)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="${mon}">${m(impuesto)}</cbc:TaxAmount>` +
    `<cac:TaxCategory>${esquemaTributo(a)}</cac:TaxCategory></cac:TaxSubtotal>`;
  let s = `<cac:TaxTotal><cbc:TaxAmount currencyID="${mon}">${m(c.igv)}</cbc:TaxAmount>`;
  if (c.totalGravada > 0) s += sub(c.totalGravada, c.igv, '10');
  if (c.totalExonerada > 0) s += sub(c.totalExonerada, 0, '20');
  if (c.totalInafecta > 0) s += sub(c.totalInafecta, 0, '30');
  return s + '</cac:TaxTotal>';
}

function lineas(c: CpeParaXml, etiqueta: 'InvoiceLine' | 'CreditNoteLine' | 'DebitNoteLine'): string {
  const cant = etiqueta === 'InvoiceLine' ? 'InvoicedQuantity' : etiqueta === 'CreditNoteLine' ? 'CreditedQuantity' : 'DebitedQuantity';
  const mon = c.moneda;
  return c.items
    .map((it, i) => {
      const pct = it.afectacion === '10' ? '18' : '0';
      return (
        `<cac:${etiqueta}><cbc:ID>${i + 1}</cbc:ID>` +
        `<cbc:${cant} unitCode="${x(it.unidad)}" unitCodeListID="UN/ECE rec 20" unitCodeListAgencyName="United Nations Economic Commission for Europe">${d(it.cantidad)}</cbc:${cant}>` +
        `<cbc:LineExtensionAmount currencyID="${mon}">${m(it.valorVenta)}</cbc:LineExtensionAmount>` +
        `<cac:PricingReference><cac:AlternativeConditionPrice><cbc:PriceAmount currencyID="${mon}">${d(it.precioUnitario)}</cbc:PriceAmount>` +
        `<cbc:PriceTypeCode listName="Tipo de Precio" listAgencyName="PE:SUNAT" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo16">01</cbc:PriceTypeCode>` +
        `</cac:AlternativeConditionPrice></cac:PricingReference>` +
        `<cac:TaxTotal><cbc:TaxAmount currencyID="${mon}">${m(it.igv)}</cbc:TaxAmount>` +
        `<cac:TaxSubtotal><cbc:TaxableAmount currencyID="${mon}">${m(it.valorVenta)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="${mon}">${m(it.igv)}</cbc:TaxAmount>` +
        `<cac:TaxCategory><cbc:Percent>${pct}</cbc:Percent>` +
        `<cbc:TaxExemptionReasonCode listAgencyName="PE:SUNAT" listName="Afectacion del IGV" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo07">${it.afectacion}</cbc:TaxExemptionReasonCode>` +
        `${esquemaTributo(it.afectacion)}</cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>` +
        `<cac:Item><cbc:Description>${x(it.descripcion)}</cbc:Description>` +
        (it.codigo?.trim() ? `<cac:SellersItemIdentification><cbc:ID>${x(it.codigo)}</cbc:ID></cac:SellersItemIdentification>` : '') +
        `</cac:Item><cac:Price><cbc:PriceAmount currencyID="${mon}">${d(it.valorUnitario)}</cbc:PriceAmount></cac:Price></cac:${etiqueta}>`
      );
    })
    .join('');
}

function notas(c: CpeParaXml): string {
  let s = `<cbc:Note languageLocaleID="1000">${x(montoEnLetras(c.total, c.moneda))}</cbc:Note>`;
  if (c.detraccion) s += '<cbc:Note languageLocaleID="2006">Operación sujeta a detracción</cbc:Note>';
  return s;
}

/** Factura o boleta. */
function invoice(c: CpeParaXml): string {
  const mon = c.moneda;
  const operacion = c.detraccion ? '1001' : '0101';
  const vence = c.fechaVencimiento && c.fechaVencimiento !== c.fechaEmision ? `<cbc:DueDate>${x(c.fechaVencimiento)}</cbc:DueDate>` : '';

  let pago = '';
  if (c.detraccion) {
    pago +=
      `<cac:PaymentMeans><cbc:ID>Detraccion</cbc:ID><cbc:PaymentMeansCode>001</cbc:PaymentMeansCode>` +
      `<cac:PayeeFinancialAccount><cbc:ID>${x(c.detraccion.cuenta)}</cbc:ID></cac:PayeeFinancialAccount></cac:PaymentMeans>` +
      `<cac:PaymentTerms><cbc:ID>Detraccion</cbc:ID><cbc:PaymentMeansID>${x(c.detraccion.codigo)}</cbc:PaymentMeansID>` +
      `<cbc:PaymentPercent>${d(c.detraccion.porcentaje)}</cbc:PaymentPercent><cbc:Amount currencyID="PEN">${m(c.detraccion.monto)}</cbc:Amount></cac:PaymentTerms>`;
  }
  if (c.tipo === '01') {
    if (c.formaPago === 'credito') {
      const neto = c.cuotas.reduce((s, q) => s + q.monto, 0);
      pago += `<cac:PaymentTerms><cbc:ID>FormaPago</cbc:ID><cbc:PaymentMeansID>Credito</cbc:PaymentMeansID><cbc:Amount currencyID="${mon}">${m(neto)}</cbc:Amount></cac:PaymentTerms>`;
      c.cuotas.forEach((q, i) => {
        pago +=
          `<cac:PaymentTerms><cbc:ID>FormaPago</cbc:ID><cbc:PaymentMeansID>Cuota${String(i + 1).padStart(3, '0')}</cbc:PaymentMeansID>` +
          `<cbc:Amount currencyID="${mon}">${m(q.monto)}</cbc:Amount><cbc:PaymentDueDate>${x(q.fecha)}</cbc:PaymentDueDate></cac:PaymentTerms>`;
      });
    } else {
      pago += '<cac:PaymentTerms><cbc:ID>FormaPago</cbc:ID><cbc:PaymentMeansID>Contado</cbc:PaymentMeansID></cac:PaymentTerms>';
    }
  }

  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" ${NS_COMUNES}>` +
    EXTENSIONES +
    '<cbc:UBLVersionID>2.1</cbc:UBLVersionID><cbc:CustomizationID>2.0</cbc:CustomizationID>' +
    `<cbc:ID>${x(c.serie)}-${c.numero}</cbc:ID><cbc:IssueDate>${x(c.fechaEmision)}</cbc:IssueDate><cbc:IssueTime>${x(c.horaEmision)}</cbc:IssueTime>` +
    vence +
    `<cbc:InvoiceTypeCode listAgencyName="PE:SUNAT" listName="Tipo de Documento" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo01" listID="${operacion}" name="Tipo de Operacion">${c.tipo}</cbc:InvoiceTypeCode>` +
    notas(c) +
    `<cbc:DocumentCurrencyCode listID="ISO 4217 Alpha" listName="Currency" listAgencyName="United Nations Economic Commission for Europe">${mon}</cbc:DocumentCurrencyCode>` +
    `<cbc:LineCountNumeric>${c.items.length}</cbc:LineCountNumeric>` +
    firma(c.emisor.ruc, c.emisor.razonSocial) +
    emisor(c) +
    cliente(c) +
    pago +
    totalTributos(c) +
    `<cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="${mon}">${m(c.totalGravada + c.totalExonerada + c.totalInafecta)}</cbc:LineExtensionAmount>` +
    `<cbc:TaxInclusiveAmount currencyID="${mon}">${m(c.total)}</cbc:TaxInclusiveAmount>` +
    `<cbc:PayableAmount currencyID="${mon}">${m(c.total)}</cbc:PayableAmount></cac:LegalMonetaryTotal>` +
    lineas(c, 'InvoiceLine') +
    '</Invoice>'
  );
}

/** Nota de crédito o de débito. */
function nota(c: CpeParaXml): string {
  if (!c.referencia) throw new Error('La nota necesita el comprobante de referencia');
  const credito = c.tipo === '07';
  const raiz = credito ? 'CreditNote' : 'DebitNote';
  const mon = c.moneda;
  const ref = `${c.referencia.serie}-${c.referencia.numero}`;
  const totalTag = credito ? 'LegalMonetaryTotal' : 'RequestedMonetaryTotal';
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<${raiz} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${raiz}-2" ${NS_COMUNES}>` +
    EXTENSIONES +
    '<cbc:UBLVersionID>2.1</cbc:UBLVersionID><cbc:CustomizationID>2.0</cbc:CustomizationID>' +
    `<cbc:ID>${x(c.serie)}-${c.numero}</cbc:ID><cbc:IssueDate>${x(c.fechaEmision)}</cbc:IssueDate><cbc:IssueTime>${x(c.horaEmision)}</cbc:IssueTime>` +
    notas(c) +
    `<cbc:DocumentCurrencyCode listID="ISO 4217 Alpha" listName="Currency" listAgencyName="United Nations Economic Commission for Europe">${mon}</cbc:DocumentCurrencyCode>` +
    `<cac:DiscrepancyResponse><cbc:ReferenceID>${x(ref)}</cbc:ReferenceID>` +
    `<cbc:ResponseCode listAgencyName="PE:SUNAT" listName="${credito ? 'Tipo de nota de credito' : 'Tipo de nota de debito'}" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:${credito ? 'catalogo09' : 'catalogo10'}">${x(c.motivoCodigo ?? '')}</cbc:ResponseCode>` +
    `<cbc:Description>${x(c.motivoTexto ?? '')}</cbc:Description></cac:DiscrepancyResponse>` +
    `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${x(ref)}</cbc:ID>` +
    `<cbc:DocumentTypeCode listAgencyName="PE:SUNAT" listName="Tipo de Documento" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo01">${x(c.referencia.tipo)}</cbc:DocumentTypeCode>` +
    '</cac:InvoiceDocumentReference></cac:BillingReference>' +
    firma(c.emisor.ruc, c.emisor.razonSocial) +
    emisor(c) +
    cliente(c) +
    totalTributos(c) +
    `<cac:${totalTag}><cbc:LineExtensionAmount currencyID="${mon}">${m(c.totalGravada + c.totalExonerada + c.totalInafecta)}</cbc:LineExtensionAmount>` +
    `<cbc:TaxInclusiveAmount currencyID="${mon}">${m(c.total)}</cbc:TaxInclusiveAmount>` +
    `<cbc:PayableAmount currencyID="${mon}">${m(c.total)}</cbc:PayableAmount></cac:${totalTag}>` +
    lineas(c, credito ? 'CreditNoteLine' : 'DebitNoteLine') +
    `</${raiz}>`
  );
}

export function construirXmlCpe(c: CpeParaXml): string {
  return c.tipo === '01' || c.tipo === '03' ? invoice(c) : nota(c);
}

// ─── Bajas ─────────────────────────────────────────────────────────

export interface BajaParaXml {
  emisor: { ruc: string; razonSocial: string };
  tipo: 'RA' | 'RC';
  fecha: string;
  correlativo: number;
  fechaReferencia: string;
  motivo: string;
  comprobante: {
    tipo: TipoCpe;
    serie: string;
    numero: number;
    moneda: 'PEN' | 'USD';
    cliente: { tipoDoc: string; numero: string };
    totalGravada: number;
    totalExonerada: number;
    totalInafecta: number;
    igv: number;
    total: number;
    referencia?: { tipo: string; serie: string; numero: number } | null;
  };
}

export const idBaja = (b: Pick<BajaParaXml, 'tipo' | 'fecha' | 'correlativo'>) => `${b.tipo}-${b.fecha.replace(/-/g, '')}-${b.correlativo}`;

const NS_SAC = 'xmlns:sac="urn:sunat:names:specification:ubl:peru:schema:xsd:SunatAggregateComponents-1"';

function emisorBaja(b: BajaParaXml): string {
  return (
    `<cac:AccountingSupplierParty><cbc:CustomerAssignedAccountID>${x(b.emisor.ruc)}</cbc:CustomerAssignedAccountID><cbc:AdditionalAccountID>6</cbc:AdditionalAccountID>` +
    `<cac:Party><cac:PartyLegalEntity><cbc:RegistrationName>${x(b.emisor.razonSocial)}</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>`
  );
}

/** Comunicación de baja (facturas y sus notas) o resumen diario con estado 3 = anulado (boletas y sus notas). */
export function construirXmlBaja(b: BajaParaXml): string {
  const c = b.comprobante;
  const cabecera = (raiz: string, version: string) =>
    '<?xml version="1.0" encoding="UTF-8"?>' +
    `<${raiz} xmlns="urn:sunat:names:specification:ubl:peru:schema:xsd:${raiz}-1" ${NS_COMUNES} ${NS_SAC}>` +
    EXTENSIONES +
    `<cbc:UBLVersionID>2.0</cbc:UBLVersionID><cbc:CustomizationID>${version}</cbc:CustomizationID>` +
    `<cbc:ID>${idBaja(b)}</cbc:ID><cbc:ReferenceDate>${x(b.fechaReferencia)}</cbc:ReferenceDate><cbc:IssueDate>${x(b.fecha)}</cbc:IssueDate>` +
    firma(b.emisor.ruc, b.emisor.razonSocial) +
    emisorBaja(b);

  if (b.tipo === 'RA') {
    return (
      cabecera('VoidedDocuments', '1.0') +
      `<sac:VoidedDocumentsLine><cbc:LineID>1</cbc:LineID><cbc:DocumentTypeCode>${c.tipo}</cbc:DocumentTypeCode>` +
      `<sac:DocumentSerialID>${x(c.serie)}</sac:DocumentSerialID><sac:DocumentNumberID>${c.numero}</sac:DocumentNumberID>` +
      `<sac:VoidReasonDescription>${x(b.motivo)}</sac:VoidReasonDescription></sac:VoidedDocumentsLine>` +
      '</VoidedDocuments>'
    );
  }

  const mon = c.moneda;
  const pago = (monto: number, instr: string) =>
    monto > 0 ? `<sac:BillingPayment><cbc:PaidAmount currencyID="${mon}">${m(monto)}</cbc:PaidAmount><cbc:InstructionID>${instr}</cbc:InstructionID></sac:BillingPayment>` : '';
  const ref = c.referencia
    ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${x(c.referencia.serie)}-${c.referencia.numero}</cbc:ID>` +
      `<cbc:DocumentTypeCode>${x(c.referencia.tipo)}</cbc:DocumentTypeCode></cac:InvoiceDocumentReference></cac:BillingReference>`
    : '';
  return (
    cabecera('SummaryDocuments', '1.1') +
    `<sac:SummaryDocumentsLine><cbc:LineID>1</cbc:LineID><cbc:DocumentTypeCode>${c.tipo}</cbc:DocumentTypeCode><cbc:ID>${x(c.serie)}-${c.numero}</cbc:ID>` +
    `<cac:AccountingCustomerParty><cbc:CustomerAssignedAccountID>${x(c.cliente.numero)}</cbc:CustomerAssignedAccountID>` +
    `<cbc:AdditionalAccountID>${x(c.cliente.tipoDoc)}</cbc:AdditionalAccountID></cac:AccountingCustomerParty>` +
    ref +
    '<cac:Status><cbc:ConditionCode>3</cbc:ConditionCode></cac:Status>' +
    `<sac:TotalAmount currencyID="${mon}">${m(c.total)}</sac:TotalAmount>` +
    pago(c.totalGravada, '01') +
    pago(c.totalExonerada, '02') +
    pago(c.totalInafecta, '03') +
    `<cac:TaxTotal><cbc:TaxAmount currencyID="${mon}">${m(c.igv)}</cbc:TaxAmount>` +
    `<cac:TaxSubtotal><cbc:TaxAmount currencyID="${mon}">${m(c.igv)}</cbc:TaxAmount>` +
    '<cac:TaxCategory><cac:TaxScheme><cbc:ID>1000</cbc:ID><cbc:Name>IGV</cbc:Name><cbc:TaxTypeCode>VAT</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory>' +
    '</cac:TaxSubtotal></cac:TaxTotal></sac:SummaryDocumentsLine>' +
    '</SummaryDocuments>'
  );
}

// ─── Monto en letras (leyenda 1000) ────────────────────────────────

const UNIDADES = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE',
  'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIUNO', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO',
  'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const DECENAS = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const CENTENAS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

function hasta999(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100);
  const r = n % 100;
  let s = CENTENAS[c] ?? '';
  if (r > 0) {
    let resto: string;
    if (r < 30) resto = UNIDADES[r] ?? '';
    else {
      const dec = Math.floor(r / 10);
      const u = r % 10;
      resto = (DECENAS[dec] ?? '') + (u ? ` Y ${UNIDADES[u] ?? ''}` : '');
    }
    s = s ? `${s} ${resto}` : resto;
  }
  return s;
}

/** Entero en letras (español, hasta 999 999 999 999). */
export function enteroEnLetras(n: number): string {
  if (n === 0) return 'CERO';
  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  // "uno" delante de mil/millones se acorta: veintiún mil, treinta y un mil, ciento un millones
  const apocope = (s: string) => s.replace(/VEINTIUNO$/, 'VEINTIÚN').replace(/UNO$/, 'UN');
  if (millones) partes.push(millones === 1 ? 'UN MILLÓN' : `${apocope(enteroEnLetras(millones))} MILLONES`);
  if (miles) partes.push(miles === 1 ? 'MIL' : `${apocope(hasta999(miles))} MIL`);
  if (resto) partes.push(hasta999(resto));
  return partes.join(' ').replace(/\s+/g, ' ').trim();
}

/** "CIENTO DIECIOCHO CON 00/100 SOLES". */
export function montoEnLetras(monto: number, moneda: 'PEN' | 'USD'): string {
  const centimos = Math.round(monto * 100);
  const entero = Math.floor(centimos / 100);
  const dec = String(centimos % 100).padStart(2, '0');
  return `${enteroEnLetras(entero)} CON ${dec}/100 ${moneda === 'USD' ? 'DÓLARES AMERICANOS' : 'SOLES'}`;
}
