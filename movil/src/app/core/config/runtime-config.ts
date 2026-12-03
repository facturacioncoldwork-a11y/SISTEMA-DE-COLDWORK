/**
 * Configuración leída al ARRANCAR la app (no al compilar): public/config.json.
 * En el APK va dentro del paquete; GitHub Actions la genera con scripts/generar-config.mjs.
 * Solo datos PÚBLICOS: URL y publishable key. Nunca secret keys (un APK se puede abrir y leer).
 */
export interface RuntimeConfig {
  supabaseUrl: string;
  supabaseKey: string;
  /** Base de la API NestJS, ej. https://coldwork-api.onrender.com/api */
  apiUrl: string;
  entorno: string;
}

let config: RuntimeConfig | null = null;

export async function cargarConfig(): Promise<void> {
  const res = await fetch('/config.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`No se pudo leer /config.json (HTTP ${res.status})`);
  fijarConfig((await res.json()) as RuntimeConfig);
}

/** Valida y deja lista la configuración (también lo usan las pruebas). */
export function fijarConfig(datos: RuntimeConfig): void {
  if (!datos.supabaseUrl || !datos.supabaseKey || !datos.apiUrl) {
    throw new Error('config.json incompleto: faltan supabaseUrl, supabaseKey o apiUrl');
  }
  config = { ...datos, apiUrl: datos.apiUrl.replace(/\/$/, '') };
}

export function getConfig(): RuntimeConfig {
  if (!config) throw new Error('La configuración aún no se cargó (cargarConfig)');
  return config;
}
