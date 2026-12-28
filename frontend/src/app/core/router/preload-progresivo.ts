import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, of, timer } from 'rxjs';
import { mergeMap } from 'rxjs/operators';

/**
 * Precarga de módulos ESCALONADA y consciente de la conexión.
 *
 * Antes se usaba `PreloadAllModules`, que al abrir la app descarga de golpe TODOS los
 * módulos (son muchos y pesados): eso satura la red y la CPU justo cuando el usuario
 * recién abre o recarga, y se siente lento. Aquí:
 *   - No se precarga nada en conexiones lentas o con "ahorro de datos" (celular en campo):
 *     cada módulo se baja solo cuando se entra.
 *   - En conexión normal se precarga en segundo plano, pero DESPUÉS de que la app ya es
 *     usable y de a uno (escalonado), para no competir con la primera interacción.
 *
 * El usuario nunca espera por esto: si entra a un módulo antes de que se precargue, el
 * router lo descarga en ese momento igual que siempre.
 */
@Injectable({ providedIn: 'root' })
export class PreloadProgresivo implements PreloadingStrategy {
  /** Arranca la precarga tras este margen (ms), ya pasada la carga inicial. */
  private static readonly INICIO_MS = 2500;
  /** Separación entre un módulo y el siguiente (ms). */
  private static readonly PASO_MS = 700;

  private contador = 0;

  preload(_route: Route, load: () => Observable<unknown>): Observable<unknown> {
    if (this.conexionLenta()) return of(null);
    const retraso = PreloadProgresivo.INICIO_MS + this.contador++ * PreloadProgresivo.PASO_MS;
    return timer(retraso).pipe(mergeMap(() => load()));
  }

  /** Conexión lenta o con ahorro de datos: mejor no precargar nada. */
  private conexionLenta(): boolean {
    const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!c) return false;
    if (c.saveData) return true;
    const t = c.effectiveType;
    return t === 'slow-2g' || t === '2g' || t === '3g';
  }
}
