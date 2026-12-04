// Junta el build del modo demo (dist-demo/browser) en UN solo archivo HTML que se abre con
// doble clic, sin servidor: dist-demo/coldwork-tecnicos-demo.html
//
// Cómo: esbuild vuelve a empaquetar main.js y todos sus "chunks" en UN script clásico (sin
// módulos, sin import map, sin data: URLs) que va escrito dentro del HTML. Es el formato que
// aceptan casi todos los visores, incluso los que bloquean scripts cargados desde data:.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../dist-demo/browser/', import.meta.url).pathname;
const salida = new URL('../dist-demo/coldwork-tecnicos-demo.html', import.meta.url).pathname;

const r = await build({
  entryPoints: [join(dir, 'main.js')],
  bundle: true,
  format: 'iife',
  splitting: false, // los import() de las pantallas quedan dentro del mismo script
  minify: true,
  target: 'es2022',
  write: false,
  legalComments: 'none',
  logLevel: 'warning',
});
// "</script" dentro del código cerraría la etiqueta antes de tiempo
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

let html = readFileSync(join(dir, 'index.html'), 'utf8');
if (!/<script src="main[^"]*\.js" type="module"><\/script>/.test(html)) throw new Error('No se encontró el script principal en index.html');

html = html.replace(/<link rel="stylesheet" href="([^"]+\.css)"[^>]*>/g, (_, css) => `<style>${readFileSync(join(dir, css), 'utf8')}</style>`);
html = html.replace(/<noscript>.*?<\/noscript>/gs, '');
html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
html = html.replace(/<link rel="icon"[^>]*>/g, '');
html = html.replace(/<base href="[^"]*">/, '');
html = html.replace(/<script src="main[^"]*\.js" type="module"><\/script>/, () => `<script>${js}</script>`);
html = html.replace('<title>COLDWORK Técnicos</title>', '<title>COLDWORK Técnicos · DEMO</title>');

writeFileSync(salida, html);
console.log(`Demo en un archivo: ${salida} (${(html.length / 1024 / 1024).toFixed(1)} MB)`);
