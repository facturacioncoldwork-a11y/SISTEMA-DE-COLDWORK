/** Utilidades de imagen para la IA (escanear placa, leer el avance del informe). */

export async function abrirFoto(archivo: File): Promise<ImageBitmap> {
  if (!archivo.size || archivo.size > 16 * 1024 * 1024) throw new Error('La foto debe pesar hasta 16 MiB.');
  const img = await createImageBitmap(archivo);
  if (img.width * img.height > 50_000_000) {
    img.close();
    throw new Error('La foto supera los 50 megapíxeles.');
  }
  return img;
}

/**
 * Convierte una foto a JPEG en base64 reducido (lado mayor `maximo`, calidad 0.6), sin el
 * encabezado `data:`. Así entra en el límite de la API y viaja liviana con datos móviles.
 */
export async function aJpegBase64(archivo: File, maximo = 1024): Promise<string> {
  const img = await abrirFoto(archivo);
  const escala = Math.min(1, maximo / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * escala);
  c.height = Math.round(img.height * escala);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL('image/jpeg', 0.6).replace(/^data:[^;]+;base64,/, '');
}
