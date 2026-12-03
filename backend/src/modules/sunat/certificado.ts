import forge from 'node-forge';

export interface Certificado {
  /** Clave privada y certificado en PEM, para firmar. */
  clavePem: string;
  certPem: string;
  titular: string;
  /** RUC que figura en el certificado (si lo trae). */
  ruc: string;
  vence: string;
  desde: string;
}

const RUC = /\b(?:10|15|17|20)\d{9}\b/;

/** Lee un certificado digital .pfx / .p12 con su contraseña. */
export function leerPfx(pfxBase64: string, contrasena: string): Certificado {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    const der = forge.util.decode64(pfxBase64);
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), contrasena);
  } catch {
    throw new Error('No se pudo abrir el certificado: revisa el archivo .pfx y su contraseña');
  }

  const claves = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ]
    .map((b) => b.key as forge.pki.rsa.PrivateKey | undefined)
    .filter((k): k is forge.pki.rsa.PrivateKey => !!k);
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [])
    .map((b) => b.cert)
    .filter((c): c is forge.pki.Certificate => !!c);
  if (!claves.length || !certs.length) throw new Error('El archivo no trae la clave privada y el certificado');

  // El certificado que corresponde a la clave privada (mismo módulo RSA)
  const clave = claves[0]!;
  const cert =
    certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n?.equals(clave.n)) ??
    (() => {
      throw new Error('La clave privada no corresponde a ningún certificado del archivo');
    })();

  const atributos = cert.subject.attributes.map((a) => String(a.value ?? ''));
  const cn = String(cert.subject.getField('CN')?.value ?? '');
  const ruc = atributos.map((v) => RUC.exec(v)?.[0]).find(Boolean) ?? '';
  return {
    clavePem: forge.pki.privateKeyToPem(clave),
    certPem: forge.pki.certificateToPem(cert),
    titular: (cn || atributos.join(' ')).slice(0, 200),
    ruc,
    vence: cert.validity.notAfter.toISOString().slice(0, 10),
    desde: cert.validity.notBefore.toISOString().slice(0, 10),
  };
}
