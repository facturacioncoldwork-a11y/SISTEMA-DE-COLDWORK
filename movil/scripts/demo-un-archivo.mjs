// Junta el build del modo demo (dist-demo/browser) en UN solo archivo HTML que se abre con
// doble clic, sin servidor: dist-demo/coldwork-tecnicos-demo.html
//
// Cómo: cada .js va dentro del HTML como data: URL y un "import map" los conecta por nombre.
// Los import entre archivos ("./chunk-X.js") se cambian a nombres ("cw/chunk-X.js") porque
// un módulo cargado desde data: no puede resolver rutas relativas.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../dist-demo/browser/', import.meta.url).pathname;
const salida = new URL('../dist-demo/coldwork-tecnicos-demo.html', import.meta.url).pathname;
const nombre = (f) => `cw/${f}`;

const archivos = readdirSync(dir).filter((f) => f.endsWith('.js'));
const mapa = {};
for (const f of archivos) {
  let js = readFileSync(join(dir, f), 'utf8');
  // Comillas simples, dobles o invertidas (import(`./chunk-X.js`)); main.js puede no llevar sufijo
  js = js.replace(/(["'`])\.\/([\w.-]+\.js)\1/g, (_, q, archivo) => `${q}${nombre(archivo)}${q}`);
  js = js.replace(/\/\/# sourceMappingURL=.*$/m, '');
  const quedan = js.match(/["'`]\.\/[\w.-]+\.js["'`]/g);
  if (quedan) throw new Error(`${f} aún tiene imports relativos: ${quedan.slice(0, 3).join(', ')}`);
  mapa[nombre(f)] = `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`;
}

let html = readFileSync(join(dir, 'index.html'), 'utf8');
const principal = /<script src="(main[^"]*\.js)" type="module"><\/script>/.exec(html)?.[1];
if (!principal) throw new Error('No se encontró el script principal en index.html');

// Estilos dentro del HTML
html = html.replace(/<link rel="stylesheet" href="([^"]+\.css)"[^>]*>/g, (_, css) => `<style>${readFileSync(join(dir, css), 'utf8')}</style>`);
html = html.replace(/<noscript>.*?<\/noscript>/gs, '');
html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
html = html.replace(/<link rel="icon"[^>]*>/g, '');
html = html.replace(/<base href="[^"]*">/, '');
html = html.replace(
  /<script src="main[^"]*\.js" type="module"><\/script>/,
  `<script type="importmap">${JSON.stringify({ imports: mapa })}</script>\n<script type="module">import '${nombre(principal)}';</script>`,
);
html = html.replace('<title>COLDWORK Técnicos</title>', '<title>COLDWORK Técnicos · DEMO</title>');

writeFileSync(salida, html);
console.log(`Demo en un archivo: ${salida} (${(html.length / 1024 / 1024).toFixed(1)} MB, ${archivos.length} módulos)`);
