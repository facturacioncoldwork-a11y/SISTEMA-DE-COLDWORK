import { type HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { type ApplicationConfig, type EnvironmentProviders, type Provider, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, RouteReuseStrategy, withComponentInputBinding } from '@angular/router';
import { IonicRouteStrategy } from '@ionic/angular/ionic-route-strategy';
import { provideIonicAngular } from '@ionic/angular/provide';
import { routes } from './app.routes';
import { apiInterceptor } from './core/api/api.interceptor';

export interface OpcionesApp {
  /** Interceptores que van ANTES del de la API (el modo demo responde con datos simulados). */
  interceptores?: HttpInterceptorFn[];
  /** Proveedores extra (el modo demo usa un historial en memoria). */
  proveedores?: (Provider | EnvironmentProviders)[];
}

export function crearAppConfig({ interceptores = [], proveedores = [] }: OpcionesApp = {}): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      provideHttpClient(withInterceptors([...interceptores, apiInterceptor])),
      provideRouter(routes, withComponentInputBinding()),
      { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
      // Material Design: se ve como app de Android
      provideIonicAngular({ mode: 'md' }),
      ...proveedores,
    ],
  };
}

export const appConfig = crearAppConfig();
