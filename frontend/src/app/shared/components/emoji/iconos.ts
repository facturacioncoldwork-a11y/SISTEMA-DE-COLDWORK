/**
 * Catálogo de stickers/emojis de COLDWORK: archivos propios en `public/emojis/<nombre>.svg`.
 *
 * Son dibujos de Noto Emoji (Google), licencia Apache 2.0: no exige crédito en pantalla.
 * La licencia va junto a los archivos (`public/emojis/LICENSE.txt`) y en docs/CREDITOS.md.
 * No usar Twemoji ni Noto ANIMADO: son CC BY 4.0 y obligan a mostrar el crédito en la app.
 *
 * Para usar un sticker de otra página:  <app-emoji url="https://..." nombre="estrella" />
 * (si ese link falla, cae al catálogo de `nombre`).
 *
 * Para agregar uno: guarda el SVG en `public/emojis/` y suma su nombre aquí.
 */
export const ICONOS = [
  'saludo',
  'copo',
  'correo',
  'edificio',
  'cohete',
  'caja',
  'camion',
  'grafico',
  'estrella',
  'sol',
  'luna',
  'idea',
  'fiesta',
  'reloj',
  'dinero',
  'herramienta',
  'persona',
  'libro',
] as const;

export type NombreIcono = (typeof ICONOS)[number];

/** Archivo del catálogo para un nombre. */
export function archivoEmoji(nombre: NombreIcono): string {
  return `emojis/${nombre}.svg`;
}
