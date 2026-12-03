import { SignedXml } from 'xml-crypto';
import { ID_FIRMA } from './gre-xml.js';

/**
 * Firma XMLDSig "enveloped" como la pide SUNAT: RSA-SHA1, c14n, referencia al documento
 * completo (URI vacía) y la firma dentro de ext:ExtensionContent.
 */
export function firmarXml(xml: string, clavePem: string, certPem: string): { xml: string; hash: string } {
  const certBase64 = certPem.replace(/-----(BEGIN|END) CERTIFICATE-----/g, '').replace(/\s+/g, '');
  const sig = new SignedXml({
    privateKey: clavePem,
    publicCert: certPem,
    signatureAlgorithm: 'http://www.w3.org/2000/09/xmldsig#rsa-sha1',
    canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    getKeyInfoContent: () => `<ds:X509Data><ds:X509Certificate>${certBase64}</ds:X509Certificate></ds:X509Data>`,
  });
  sig.addReference({
    xpath: '/*',
    transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature'],
    digestAlgorithm: 'http://www.w3.org/2000/09/xmldsig#sha1',
    isEmptyUri: true,
  });
  sig.computeSignature(xml, {
    prefix: 'ds',
    attrs: { Id: ID_FIRMA },
    location: { reference: "//*[local-name(.)='ExtensionContent']", action: 'append' },
  });
  const firmado = sig.getSignedXml();
  const hash = /<ds:DigestValue>([^<]+)<\/ds:DigestValue>/.exec(firmado)?.[1] ?? '';
  return { xml: firmado, hash };
}

/** Comprueba la firma (para pruebas y para revisar un XML guardado). */
export function verificarFirma(xmlFirmado: string, certPem: string): boolean {
  const firma = /<ds:Signature[\s\S]*<\/ds:Signature>/.exec(xmlFirmado)?.[0];
  if (!firma) return false;
  const v = new SignedXml({ publicCert: certPem });
  v.loadSignature(firma);
  return v.checkSignature(xmlFirmado);
}
