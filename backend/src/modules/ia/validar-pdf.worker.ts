import { parentPort, workerData } from 'node:worker_threads';
import { PDFDocument } from 'pdf-lib';

try {
  const pdf = await PDFDocument.load(workerData as Uint8Array, {
    throwOnInvalidObject: true,
    updateMetadata: false,
  });
  const paginas = pdf.getPageCount();
  const valido = paginas > 0 && paginas <= 30 && pdf.getPages().every((pagina) => {
    const { width, height } = pagina.getSize();
    return width > 0 && height > 0 && width <= 4096 && height <= 4096 && width * height <= 6_000_000;
  });
  parentPort?.postMessage(valido);
} catch {
  parentPort?.postMessage(false);
}
