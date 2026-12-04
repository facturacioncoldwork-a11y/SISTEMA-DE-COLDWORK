/**
 * MODO DEMO: la app real con datos inventados y sin backend (para mostrarla o probarla en un
 * navegador). No se conecta a Supabase ni a la API: todo vive en memoria y se reinicia al recargar.
 * Compilar:  npm run demo   →   dist-demo/coldwork-tecnicos-demo.html (un solo archivo)
 */
import { APP_BASE_HREF, PlatformLocation } from '@angular/common';
import { MockPlatformLocation } from '@angular/common/testing';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from '../app/app';
import { crearAppConfig } from '../app/app.config';
import { fijarConfig } from '../app/core/config/runtime-config';
import { demoInterceptor } from './demo.interceptor';
import { USUARIO_DEMO } from './datos-demo';

const SUPABASE = 'https://demo.supabase.invalid';

// 1) Si el visor no deja usar localStorage (iframe aislado), se usa uno en memoria
try {
  localStorage.getItem('x');
} catch {
  const m = new Map<string, string>();
  const memoria = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
  Object.defineProperty(window, 'localStorage', { value: memoria, configurable: true });
}

// crypto.randomUUID solo existe en contextos seguros (https); un iframe aislado puede no serlo
if (typeof crypto.randomUUID !== 'function') {
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    value: () => {
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    },
  });
}

// 2) Supabase simulado: cualquier correo y contraseña entra como el técnico de prueba; fotos "subidas" en memoria
const fetchReal = window.fetch.bind(window);
window.fetch = async (entrada: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
  if (!url.startsWith(SUPABASE)) return fetchReal(entrada, init);
  const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { 'content-type': 'application/json' } });
  if (url.includes('/auth/v1/token')) {
    const ahora = Math.floor(Date.now() / 1000);
    return json({ access_token: 'demo.eyJzdWIiOiJkZW1vIn0.demo', token_type: 'bearer', expires_in: 315360000, expires_at: ahora + 315360000, refresh_token: 'demo', user: USUARIO_DEMO });
  }
  if (url.includes('/auth/v1/logout')) return new Response(null, { status: 204 });
  if (url.includes('/auth/v1/user')) return json(USUARIO_DEMO);
  if (url.includes('/storage/v1/object/')) return json({ Key: url.split('/storage/v1/object/')[1], Id: crypto.randomUUID() });
  return json({});
};

// 3) GPS simulado (Lima) por si el visor no da permiso de ubicación
Object.defineProperty(navigator, 'geolocation', {
  configurable: true,
  value: {
    getCurrentPosition: (ok: PositionCallback) =>
      setTimeout(() => ok({ coords: { latitude: -12.0464, longitude: -77.0428, accuracy: 12 }, timestamp: Date.now() } as GeolocationPosition), 400),
    watchPosition: () => 0,
    clearWatch: () => undefined,
  },
});

fijarConfig({ supabaseUrl: SUPABASE, supabaseKey: 'sb_publishable_demo', apiUrl: 'https://demo.coldwork.invalid/api', entorno: 'demo' });
// Historial en memoria: los visores aislados (iframe) no dejan tocar el historial del navegador
bootstrapApplication(
  App,
  crearAppConfig({
    interceptores: [demoInterceptor],
    proveedores: [
      { provide: PlatformLocation, useClass: MockPlatformLocation },
      { provide: APP_BASE_HREF, useValue: '/' },
    ],
  }),
).catch((e) => console.error(e));
