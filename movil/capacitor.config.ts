import type { CapacitorConfig } from '@capacitor/cli';

/**
 * App de técnicos de COLDWORK (Android).
 * La app se sirve dentro del celular desde https://localhost: ese origen debe estar en
 * CORS_ORIGINS del backend (Render) para que pueda llamar a la API.
 */
const config: CapacitorConfig = {
  appId: 'pe.coldwork.tecnicos',
  appName: 'COLDWORK Técnicos',
  webDir: 'dist/browser',
  android: {
    // Solo HTTPS: la API (Render) y Supabase ya lo son
    allowMixedContent: false,
  },
};

export default config;
