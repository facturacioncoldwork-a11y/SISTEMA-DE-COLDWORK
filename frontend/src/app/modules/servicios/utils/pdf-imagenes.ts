const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PIXELES = 6_000_000;
export const MAX_PAGINAS = 30;

export function comprobarPagina(ancho: number, alto: number) {
  if (!(ancho > 0 && alto > 0 && ancho <= 4096 && alto <= 4096 && ancho * alto <= MAX_PIXELES)) {
    throw new Error('Las dimensiones de la página exceden el límite del informe.');
  }
}

async function abrirPdf(datos: ArrayBuffer, convertir: boolean, limite: number) {
  if (datos.byteLength < 5 || datos.byteLength > MAX_BYTES ||
      new TextDecoder().decode(datos.slice(0, 5)) !== '%PDF-') {
    throw new Error('Selecciona un PDF válido de hasta 2 MiB.');
  }
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist');
  GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.min.mjs', document.baseURI).href;
  const tarea = getDocument({
    data: new Uint8Array(datos),
    stopAtErrors: true,
    maxImageSize: MAX_PIXELES,
    canvasMaxAreaInBytes: MAX_PIXELES * 4,
  });
  const paginas: string[] = [];
  async function procesar() {
    const doc = await tarea.promise;
    if (doc.numPages < 1 || doc.numPages > Math.min(limite, MAX_PAGINAS)) {
      throw new Error('Los anexos admiten hasta 30 páginas por informe.');
    }
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const canvas = document.createElement('canvas');
      try {
        const original = page.getViewport({ scale: 1 });
        comprobarPagina(original.width, original.height);
        if (!convertir) continue;
        const escala = Math.min(1.6, 2000 / Math.max(original.width, original.height));
        const viewport = page.getViewport({ scale: escala });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No se pudo preparar la página del anexo.');
        await page.render({ canvas, canvasContext: ctx, viewport, background: '#fff' }).promise;
        paginas.push(canvas.toDataURL('image/jpeg', 0.85));
      } finally {
        canvas.width = canvas.height = 0;
        page.cleanup();
      }
    }
    return { paginas, cantidad: doc.numPages };
  }
  let tiempo: ReturnType<typeof setTimeout> | undefined;
  const vencimiento = new Promise<never>((_, rechazar) => {
    tiempo = setTimeout(() => rechazar(new Error('El PDF tardó demasiado en procesarse.')), 30_000);
  });
  try {
    return await Promise.race([procesar(), vencimiento]);
  } finally {
    clearTimeout(tiempo);
    await tarea.destroy();
  }
}

export async function validarPdf(archivo: File, disponibles = MAX_PAGINAS) {
  if (archivo.size > MAX_BYTES) throw new Error('El PDF supera los 2 MiB.');
  return (await abrirPdf(await archivo.arrayBuffer(), false, disponibles)).cantidad;
}

/** Limita también archivos antiguos, aunque el servidor omita el tamaño en las cabeceras. */
export async function pdfAImagenes(url: string, disponibles: number): Promise<string[]> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok || !res.body) throw new Error('No se pudo descargar el anexo.');
  const lector = res.body.getReader();
  const datos = new Uint8Array(MAX_BYTES);
  let total = 0;
  try {
    while (true) {
      const { done, value } = await lector.read();
      if (done) break;
      if (total + value.length > MAX_BYTES) throw new Error('El PDF supera los 2 MiB.');
      datos.set(value, total);
      total += value.length;
    }
  } finally {
    await lector.cancel();
  }
  return (await abrirPdf(datos.buffer.slice(0, total), true, disponibles)).paginas;
}
