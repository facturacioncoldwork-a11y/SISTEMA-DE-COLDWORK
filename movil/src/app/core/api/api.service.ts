import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { getConfig } from '../config/runtime-config';

/**
 * Espera máxima de cada petición. Alta a propósito: en el plan gratis de Render el backend
 * se duerme y la primera petición puede tardar ~1 minuto en despertarlo.
 */
const ESPERA_MS = 75_000;

/** Cliente de la API NestJS (/api/v1/...). El interceptor pone el token y la empresa. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${getConfig().apiUrl}/v1`;

  get<T>(ruta: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(`${this.base}${ruta}`).pipe(timeout(ESPERA_MS)));
  }
  post<T>(ruta: string, cuerpo: unknown): Promise<T> {
    return firstValueFrom(this.http.post<T>(`${this.base}${ruta}`, cuerpo).pipe(timeout(ESPERA_MS)));
  }
  put<T>(ruta: string, cuerpo: unknown): Promise<T> {
    return firstValueFrom(this.http.put<T>(`${this.base}${ruta}`, cuerpo).pipe(timeout(ESPERA_MS)));
  }
}
