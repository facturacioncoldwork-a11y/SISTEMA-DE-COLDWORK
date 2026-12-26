import { BadRequestException } from '@nestjs/common';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { validarArchivoIa } from './validar-archivo.js';

async function pdfConPaginas(cantidad: number) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < cantidad; i++) pdf.addPage([300, 500]);
  return Buffer.from(await pdf.save()).toString('base64');
}

describe('Archivos de IA', () => {
  it('acepta un reporte legible y descarta archivos incompletos', async () => {
    await expect(validarArchivoIa(await pdfConPaginas(1), 'application/pdf')).resolves.toBeUndefined();
    const incompleto = Buffer.from('%PDF-1.7').toString('base64');
    await expect(validarArchivoIa(incompleto, 'application/pdf')).rejects.toThrow(BadRequestException);
  });

  it('limita páginas y bytes antes de enviar el reporte', async () => {
    await expect(validarArchivoIa(await pdfConPaginas(31), 'application/pdf')).rejects.toThrow(BadRequestException);
    const grande = Buffer.alloc(2 * 1024 * 1024 + 1).toString('base64');
    await expect(validarArchivoIa(grande, 'image/jpeg')).rejects.toThrow(BadRequestException);
  });

  it('comprueba el formato de la foto independientemente de la etiqueta', async () => {
    const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    await expect(validarArchivoIa(pixel, 'image/png')).resolves.toBeUndefined();
    await expect(validarArchivoIa(pixel, 'image/jpeg')).rejects.toThrow(BadRequestException);
    await expect(validarArchivoIa('texto', 'image/png')).rejects.toThrow(BadRequestException);
  });
});
