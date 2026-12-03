import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

/** Texto para el técnico a partir de un error de la API (el backend ya responde en español). */
export function mensajeError(e: unknown): string {
  if (e instanceof TimeoutError) return 'El servidor tardó demasiado. Revisa tu señal e intenta de nuevo.';
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'Sin conexión con el servidor. Revisa tus datos móviles o el Wi-Fi.';
    if (e.status === 502 || e.status === 503 || e.status === 504) return 'El servidor se está iniciando. Intenta de nuevo en unos segundos.';
    if (e.status === 401) return 'Tu sesión venció. Vuelve a iniciar sesión.';
    const m = (e.error as { message?: string | string[] } | null)?.message;
    const texto = Array.isArray(m) ? m.join(' · ') : m;
    return texto || 'No se pudo completar la acción.';
  }
  return e instanceof Error && e.message ? e.message : 'No se pudo completar la acción.';
}

/** ¿El error es por falta de red (vale la pena reintentar luego) y no un rechazo del servidor? */
export function esSinConexion(e: unknown): boolean {
  if (e instanceof TimeoutError) return true;
  return e instanceof HttpErrorResponse && (e.status === 0 || e.status === 502 || e.status === 503 || e.status === 504);
}
