import { ApplicationConfig, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners, LOCALE_ID } from '@angular/core';
import { provideServiceWorker, SwUpdate } from '@angular/service-worker';
import { provideRouter, withComponentInputBinding, withNavigationErrorHandler, withPreloading } from '@angular/router';
import { registerLocaleData } from '@angular/common';
import localeEsPE from '@angular/common/locales/es-PE';
import { providePrimeNG } from 'primeng/config';
import { MessageService } from 'primeng/api';
import { ColdworkPreset } from './core/theme/coldwork-preset';
import { routes } from './app.routes';
import { getConfig } from './core/config/runtime-config';
import { PreloadProgresivo } from './core/router/preload-progresivo';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { apiInterceptor } from './core/api/interceptors/api.interceptor';
import { InstalacionService } from './core/pwa/instalacion.service';

registerLocaleData(localeEsPE);

/**
 * Tras un despliegue nuevo, una pestaña que quedó abierta con la versión anterior pide archivos
 * (chunks) que ya cambiaron de nombre; el servidor responde con index.html y la carga falla. En ese
 * caso recargamos la página una sola vez para traer la versión nueva. El margen de 10 s evita que,
 * si el fallo fuese real (sin conexión), se quede recargando en bucle.
 */
const esErrorDeVersionVieja = (e: unknown): boolean => {
  const msg = (e as { message?: string } | null)?.message ?? String(e ?? '');
  return /ChunkLoadError|dynamically imported module|module script failed|error loading dynamically imported/i.test(msg);
};
const recargarSiVersionVieja = (e: unknown): void => {
  try {
    const ultima = Number(sessionStorage.getItem('cw_recarga_version') ?? 0);
    if (esErrorDeVersionVieja(e) && Date.now() - ultima > 10_000) {
      sessionStorage.setItem('cw_recarga_version', String(Date.now()));
      location.reload();
    }
  } catch {
    /* sessionStorage puede no estar disponible; no pasa nada */
  }
};

/** Se llama DESPUÉS de leer config.json (ver main.ts). */
export const crearAppConfig = (): ApplicationConfig => ({
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Los módulos se precargan en segundo plano de forma escalonada (no de golpe) y solo en
    // conexión decente, para no saturar el arranque; al abrirlos ya están listos (ver PreloadProgresivo).
    provideRouter(
      routes,
      withComponentInputBinding(),
      withPreloading(PreloadProgresivo),
      withNavigationErrorHandler((e) => recargarSiVersionVieja((e as { error?: unknown }).error)),
    ),
    provideHttpClient(withFetch(), withInterceptors([apiInterceptor])),
    // PWA: cachea la app para que cargue sin internet y sea instalable. El worker (ngsw-worker.js)
    // solo existe en el build de produccion; en "ng serve" (desarrollo) queda deshabilitado.
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' }),
    provideAppInitializer(() => {
      const sw = inject(SwUpdate);
      // Si la cache del worker queda inservible, recargar trae una copia limpia.
      if (sw.isEnabled) sw.unrecoverable.subscribe(() => location.reload());
      // Se instancia al arrancar para no perder el evento de instalación (puede llegar muy pronto).
      inject(InstalacionService);
    }),
    { provide: LOCALE_ID, useValue: 'es-PE' },
    providePrimeNG({
      // Licencia de PrimeUI (PrimeNG 22+). Va en config.json -> primeLicense.
      license: getConfig().primeLicense || undefined,
      theme: { preset: ColdworkPreset, options: { darkModeSelector: '.dark' } },
      translation: {
        accept: 'Aceptar',
        reject: 'Cancelar',
        emptyMessage: 'Sin resultados',
        emptyFilterMessage: 'Sin resultados',
      },
    }),
    MessageService,
  ],
});
