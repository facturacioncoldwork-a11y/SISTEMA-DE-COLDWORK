/**
 * Logo que usan TODOS los documentos (cotizaciones, órdenes de compra, informes, guías) y el menú.
 * Es el que la empresa subió en Sistema → Configuración; si no subió ninguno, el de COLDWORK.
 * ConfigEmpresaService lo fija al cargar la empresa; los generadores de PDF solo lo leen.
 */

export const LOGO_POR_DEFECTO = 'documentos/logo-coldwork.png';

let urlEmpresa: string | null = null;

export function fijarLogoEmpresa(url: string | null) {
  urlEmpresa = url;
}

export interface LogoPdf {
  /** Imagen en PNG (data URL), lista para jsPDF. */
  data: string;
  /** Tamaño real en píxeles (para no deformarlo). */
  ancho: number;
  alto: number;
}

async function cargar(url: string): Promise<LogoPdf | null> {
  try {
    const r = await fetch(new URL(url, document.baseURI).href, { cache: 'force-cache' });
    if (!r.ok || !(r.headers.get('content-type') ?? '').startsWith('image/')) return null;
    const img = await createImageBitmap(await r.blob());
    // Se pasa a PNG con un lienzo: jsPDF acepta así cualquier formato (también WebP)
    const lienzo = document.createElement('canvas');
    lienzo.width = img.width;
    lienzo.height = img.height;
    lienzo.getContext('2d')!.drawImage(img, 0, 0);
    img.close();
    return { data: lienzo.toDataURL('image/png'), ancho: lienzo.width, alto: lienzo.height };
  } catch {
    return null;
  }
}

/** Logo para el PDF: el de la empresa, o el de COLDWORK si no hay o falla. */
export async function logoParaPdf(): Promise<LogoPdf | null> {
  return (urlEmpresa ? await cargar(urlEmpresa) : null) ?? (await cargar(LOGO_POR_DEFECTO));
}

/** Tamaño en mm que entra en la caja sin deformar el logo. */
export function encajar(logo: LogoPdf, maxAncho: number, maxAlto: number): { ancho: number; alto: number } {
  const escala = Math.min(maxAncho / logo.ancho, maxAlto / logo.alto);
  return { ancho: logo.ancho * escala, alto: logo.alto * escala };
}
