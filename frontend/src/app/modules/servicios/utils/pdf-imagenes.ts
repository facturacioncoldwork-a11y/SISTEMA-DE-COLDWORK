import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';

// El worker de pdfjs lo resuelve el bundler (Angular/esbuild) a un archivo servido estáticamente.
GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

/**
 * Rasteriza cada página de un PDF a una imagen JPEG (dataURL), para incrustarla en el informe
 * (PDF y Word) como anexo. `escala` 1.6 da nitidez suficiente sin archivos enormes.
 */
export async function pdfAImagenes(datos: ArrayBuffer | Uint8Array, escala = 1.6): Promise<string[]> {
  const tarea = getDocument({ data: datos });
  const doc = await tarea.promise;
  const paginas: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: escala });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      paginas.push(canvas.toDataURL('image/jpeg', 0.85));
      page.cleanup();
    }
  } finally {
    await tarea.destroy();
  }
  return paginas;
}
