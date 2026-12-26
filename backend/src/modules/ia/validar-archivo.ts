import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { Worker } from 'node:worker_threads';
import { imageSize } from 'image-size';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PIXELES = 16_000_000;
const MAX_PDF_SIMULTANEOS = 2;
let enProceso = 0;

// El análisis de PDF se aísla para poder cancelar el trabajo sin bloquear la API.
async function validarPdf(datos: Buffer): Promise<boolean> {
  if (enProceso >= MAX_PDF_SIMULTANEOS) {
    throw new ServiceUnavailableException('Hay otros reportes en proceso. Reintenta en unos segundos.');
  }
  const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
  const worker = new Worker(new URL(`./validar-pdf.worker.${extension}`, import.meta.url), {
    workerData: datos,
    env: {},
    resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16 },
  });
  enProceso++;
  try {
    return await new Promise<boolean>((resolve) => {
      const tiempo = setTimeout(() => resolve(false), 5000);
      worker.once('message', (valido: unknown) => resolve(valido === true));
      worker.once('error', () => resolve(false));
      worker.once('exit', () => {
        clearTimeout(tiempo);
        resolve(false);
      });
    });
  } finally {
    await worker.terminate();
    enProceso--;
  }
}

export async function validarArchivoIa(base64: string, mime: string): Promise<void> {
  const datos = Buffer.from(base64, 'base64');
  if (!datos.length || datos.length > MAX_BYTES || datos.toString('base64') !== base64) {
    throw new BadRequestException('Revisa el archivo y su tamaño máximo de 2 MiB.');
  }
  if (mime === 'application/pdf') {
    if (datos.subarray(0, 5).toString('latin1') !== '%PDF-' || !(await validarPdf(datos))) {
      throw new BadRequestException('Usa un PDF válido, sin contraseña y de hasta 30 páginas.');
    }
    return;
  }
  try {
    const { type, width, height } = imageSize(datos);
    const formato = type === 'jpg' ? 'jpeg' : type;
    if (['jpeg', 'png', 'webp'].includes(formato ?? '') && mime === `image/${formato}` &&
        width > 0 && height > 0 && width * height <= MAX_PIXELES && Math.max(width, height) <= 8192) return;
  } catch {
    // Respuesta uniforme para cabeceras ilegibles o formatos no admitidos.
  }
  throw new BadRequestException('Revisa el formato y las dimensiones de la imagen.');
}
