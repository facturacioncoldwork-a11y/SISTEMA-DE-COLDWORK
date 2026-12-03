// Genera public/config.json antes de compilar el APK (lo usa GitHub Actions).
// Uso:  API_URL=https://coldwork-api.onrender.com/api node scripts/generar-config.mjs
//
// Variables (lo que no venga se toma del config.json actual):
//   API_URL        URL del backend, ej. https://coldwork-api.onrender.com/api
//   SUPABASE_URL   URL del proyecto Supabase
//   SUPABASE_KEY   publishable key (NUNCA la secret key: el APK se puede abrir y leer)
//   ENTORNO        texto que se muestra en la app, ej. "prueba"
import { readFileSync, writeFileSync } from 'node:fs';

const ruta = new URL('../public/config.json', import.meta.url);
const actual = JSON.parse(readFileSync(ruta, 'utf8'));
const env = process.env;

const config = {
  supabaseUrl: env.SUPABASE_URL || actual.supabaseUrl,
  supabaseKey: env.SUPABASE_KEY || actual.supabaseKey,
  apiUrl: env.API_URL || actual.apiUrl,
  entorno: env.ENTORNO || actual.entorno || 'prueba',
};

if (config.supabaseKey.startsWith('sb_secret_')) {
  console.error('ERROR: SUPABASE_KEY es una secret key. Usa la publishable key.');
  process.exit(1);
}
if (/localhost|127\.0\.0\.1/.test(config.apiUrl)) {
  console.warn('AVISO: API_URL apunta a', config.apiUrl, '→ en el celular "localhost" es el propio celular.');
}

writeFileSync(ruta, `${JSON.stringify(config, null, 2)}\n`);
console.log('config.json listo → API:', config.apiUrl, '· entorno:', config.entorno);
