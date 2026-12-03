/**
 * XML UBL 2.1 de la Guía de Remisión Electrónica - Remitente (tipo 09, formato GRE 2022).
 * La firma (ds:Signature) se agrega luego dentro de ext:ExtensionContent.
 */

export const ID_FIRMA = 'SignatureCW';

export interface Documento {
  tipoDoc: string;
  numero: string;
  nombre: string;
}

export interface Direccion {
  ubigeo: string;
  direccion: string;
  establecimiento?: string;
}

export interface ItemGuia {
  descripcion: string;
  cantidad: number;
  unidad: string;
  codigo?: string;
}

export interface GuiaParaXml {
  emisor: { ruc: string; razonSocial: string };
  serie: string;
  numero: number;
  fechaEmision: string;
  horaEmision: string;
  fechaTraslado: string;
  motivo: string;
  motivoDetalle?: string;
  modalidad: '01' | '02';
  vehiculoM1l: boolean;
  peso: number;
  unidadPeso: 'KGM' | 'TNE';
  bultos?: number | null;
  destinatario: Documento;
  partida: Direccion;
  llegada: Direccion;
  transportista?: { ruc: string; nombre: string; mtc?: string };
  vehiculo?: { placa: string };
  conductor?: { tipoDoc: string; numero: string; nombres: string; apellidos: string; licencia: string };
  items: ItemGuia[];
  documentoRel?: { tipo: string; numero: string; emisorRuc?: string };
  observaciones?: string;
}

/** Nombres de los documentos relacionados (catálogo 61). */
export const DOCUMENTOS_REL: Record<string, string> = {
  '01': 'Factura',
  '03': 'Boleta de venta',
  '04': 'Liquidación de compra',
  '09': 'Guía de remisión remitente',
  '31': 'Guía de remisión transportista',
  '49': 'Constancia de depósito - IVAP',
  '50': 'Declaración aduanera de mercancías',
  '80': 'Constancia de depósito - Detracción',
};

export function escaparXml(s: string): string {
  return s
    // Caracteres de control: XML 1.0 no los admite
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const x = (s: string | number) => escaparXml(String(s).trim());
const CAT06 = 'schemeName="Documento de Identidad" schemeAgencyName="PE:SUNAT" schemeURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo06"';

function parte(d: Documento): string {
  return (
    `<cac:Party><cac:PartyIdentification><cbc:ID schemeID="${x(d.tipoDoc)}" ${CAT06}>${x(d.numero)}</cbc:ID></cac:PartyIdentification>` +
    `<cac:PartyLegalEntity><cbc:RegistrationName>${x(d.nombre)}</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party>`
  );
}

function direccion(etiqueta: 'DeliveryAddress' | 'DespatchAddress', d: Direccion, ruc: string): string {
  const est = d.establecimiento ? `<cbc:AddressTypeCode listAgencyName="PE:SUNAT" listName="Establecimientos anexos" listID="${x(ruc)}">${x(d.establecimiento)}</cbc:AddressTypeCode>` : '';
  return (
    `<cac:${etiqueta}><cbc:ID schemeAgencyName="PE:INEI" schemeName="Ubigeos">${x(d.ubigeo)}</cbc:ID>${est}` +
    `<cac:AddressLine><cbc:Line>${x(d.direccion)}</cbc:Line></cac:AddressLine></cac:${etiqueta}>`
  );
}

const cantidad = (n: number, dec: number) => Number(n.toFixed(dec)).toString();

export function construirXmlGuia(g: GuiaParaXml): string {
  const id = `${g.serie}-${g.numero}`;
  const ruc = g.emisor.ruc;

  const nota = g.observaciones?.trim() ? `<cbc:Note>${x(g.observaciones)}</cbc:Note>` : '';
  const docRel = g.documentoRel?.numero
    ? `<cac:AdditionalDocumentReference><cbc:ID>${x(g.documentoRel.numero)}</cbc:ID>` +
      `<cbc:DocumentTypeCode listAgencyName="PE:SUNAT" listName="Documento relacionado al transporte" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo61">${x(g.documentoRel.tipo)}</cbc:DocumentTypeCode>` +
      `<cbc:DocumentType>${x(DOCUMENTOS_REL[g.documentoRel.tipo] ?? 'Documento')}</cbc:DocumentType>` +
      `<cac:IssuerParty><cac:PartyIdentification><cbc:ID schemeID="6" ${CAT06}>${x(g.documentoRel.emisorRuc || ruc)}</cbc:ID></cac:PartyIdentification></cac:IssuerParty>` +
      `</cac:AdditionalDocumentReference>`
    : '';

  const firma =
    `<cac:Signature><cbc:ID>${x(ID_FIRMA)}</cbc:ID><cac:SignatoryParty><cac:PartyIdentification><cbc:ID>${x(ruc)}</cbc:ID></cac:PartyIdentification>` +
    `<cac:PartyName><cbc:Name>${x(g.emisor.razonSocial)}</cbc:Name></cac:PartyName></cac:SignatoryParty>` +
    `<cac:DigitalSignatureAttachment><cac:ExternalReference><cbc:URI>#${x(ID_FIRMA)}</cbc:URI></cac:ExternalReference></cac:DigitalSignatureAttachment></cac:Signature>`;

  const motivoDetalle = g.motivo === '13' && g.motivoDetalle ? `<cbc:HandlingInstructions>${x(g.motivoDetalle)}</cbc:HandlingInstructions>` : '';
  const bultos = g.bultos ? `<cbc:TotalTransportHandlingUnitQuantity>${g.bultos}</cbc:TotalTransportHandlingUnitQuantity>` : '';
  const m1l = g.modalidad === '02' && g.vehiculoM1l ? '<cbc:SpecialInstructions>SUNAT_Envio_IndicadorTrasladoVehiculoM1L</cbc:SpecialInstructions>' : '';

  let transporte = '';
  if (g.modalidad === '01' && g.transportista) {
    const mtc = g.transportista.mtc?.trim() ? `<cbc:CompanyID>${x(g.transportista.mtc)}</cbc:CompanyID>` : '';
    transporte =
      `<cac:CarrierParty><cac:PartyIdentification><cbc:ID schemeID="6">${x(g.transportista.ruc)}</cbc:ID></cac:PartyIdentification>` +
      `<cac:PartyLegalEntity><cbc:RegistrationName>${x(g.transportista.nombre)}</cbc:RegistrationName>${mtc}</cac:PartyLegalEntity></cac:CarrierParty>`;
  } else if (g.modalidad === '02' && !g.vehiculoM1l && g.conductor) {
    const c = g.conductor;
    transporte =
      `<cac:DriverPerson><cbc:ID schemeID="${x(c.tipoDoc)}" ${CAT06}>${x(c.numero)}</cbc:ID>` +
      `<cbc:FirstName>${x(c.nombres)}</cbc:FirstName><cbc:FamilyName>${x(c.apellidos)}</cbc:FamilyName><cbc:JobTitle>Principal</cbc:JobTitle>` +
      `<cac:IdentityDocumentReference><cbc:ID>${x(c.licencia)}</cbc:ID></cac:IdentityDocumentReference></cac:DriverPerson>`;
  }
  const placa =
    g.modalidad === '02' && !g.vehiculoM1l && g.vehiculo?.placa
      ? `<cac:TransportHandlingUnit><cac:TransportEquipment><cbc:ID>${x(g.vehiculo.placa)}</cbc:ID></cac:TransportEquipment></cac:TransportHandlingUnit>`
      : '';

  const lineas = g.items
    .map(
      (it, i) =>
        `<cac:DespatchLine><cbc:ID>${i + 1}</cbc:ID>` +
        `<cbc:DeliveredQuantity unitCode="${x(it.unidad)}" unitCodeListID="UN/ECE rec 20" unitCodeListAgencyName="United Nations Economic Commission for Europe">${cantidad(it.cantidad, 10)}</cbc:DeliveredQuantity>` +
        `<cac:OrderLineReference><cbc:LineID>${i + 1}</cbc:LineID></cac:OrderLineReference>` +
        `<cac:Item><cbc:Description>${x(it.descripcion)}</cbc:Description>` +
        (it.codigo?.trim() ? `<cac:SellersItemIdentification><cbc:ID>${x(it.codigo)}</cbc:ID></cac:SellersItemIdentification>` : '') +
        `<cac:AdditionalItemProperty><cbc:Name>Indicador de bien regulado por SUNAT</cbc:Name>` +
        `<cbc:NameCode listAgencyName="PE:SUNAT" listName="Propiedad del item" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo55">7022</cbc:NameCode>` +
        `<cbc:Value>0</cbc:Value></cac:AdditionalItemProperty></cac:Item></cac:DespatchLine>`,
    )
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2" ' +
    'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" ' +
    'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" ' +
    'xmlns:ds="http://www.w3.org/2000/09/xmldsig#" ' +
    'xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">' +
    '<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>' +
    '<cbc:UBLVersionID>2.1</cbc:UBLVersionID><cbc:CustomizationID>2.0</cbc:CustomizationID>' +
    `<cbc:ID>${x(id)}</cbc:ID><cbc:IssueDate>${x(g.fechaEmision)}</cbc:IssueDate><cbc:IssueTime>${x(g.horaEmision)}</cbc:IssueTime>` +
    '<cbc:DespatchAdviceTypeCode listAgencyName="PE:SUNAT" listName="Tipo de Documento" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo01">09</cbc:DespatchAdviceTypeCode>' +
    nota +
    docRel +
    firma +
    `<cac:DespatchSupplierParty>${parte({ tipoDoc: '6', numero: ruc, nombre: g.emisor.razonSocial })}</cac:DespatchSupplierParty>` +
    `<cac:DeliveryCustomerParty>${parte(g.destinatario)}</cac:DeliveryCustomerParty>` +
    '<cac:Shipment><cbc:ID>SUNAT_Envio</cbc:ID>' +
    `<cbc:HandlingCode listAgencyName="PE:SUNAT" listName="Motivo de traslado" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo20">${x(g.motivo)}</cbc:HandlingCode>` +
    motivoDetalle +
    `<cbc:GrossWeightMeasure unitCode="${x(g.unidadPeso)}">${g.peso.toFixed(3)}</cbc:GrossWeightMeasure>` +
    bultos +
    m1l +
    '<cac:ShipmentStage>' +
    `<cbc:TransportModeCode listName="Modalidad de traslado" listAgencyName="PE:SUNAT" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo18">${x(g.modalidad)}</cbc:TransportModeCode>` +
    `<cac:TransitPeriod><cbc:StartDate>${x(g.fechaTraslado)}</cbc:StartDate></cac:TransitPeriod>` +
    transporte +
    '</cac:ShipmentStage>' +
    `<cac:Delivery>${direccion('DeliveryAddress', g.llegada, ruc)}<cac:Despatch>${direccion('DespatchAddress', g.partida, ruc)}</cac:Despatch></cac:Delivery>` +
    placa +
    '</cac:Shipment>' +
    lineas +
    '</DespatchAdvice>'
  );
}
