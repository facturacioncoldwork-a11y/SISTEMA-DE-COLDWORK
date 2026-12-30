import { DestroyRef, inject, Injectable, signal } from '@angular/core';

/** ¿Hay conexión? (los técnicos en cámaras frigoríficas y sótanos pierden la señal seguido). */
@Injectable({ providedIn: 'root' })
export class RedService {
  readonly enLinea = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  private readonly alVolver = new Set<() => void>();

  constructor() {
    const online = () => {
      this.enLinea.set(true);
      this.alVolver.forEach((f) => f());
    };
    const offline = () => this.enLinea.set(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    });
  }

  /** Ejecuta algo cada vez que vuelve la conexión (ej. reenviar cambios pendientes). */
  cuandoVuelva(f: () => void) {
    this.alVolver.add(f);
  }
}
