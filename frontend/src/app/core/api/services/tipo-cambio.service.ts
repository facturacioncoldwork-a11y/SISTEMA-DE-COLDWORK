import { inject, Injectable } from '@angular/core';
import { ApiService } from './api.service';

/** Tipo de cambio SBS (S/ por US$), el que usa SUNAT. */
export interface TipoCambioSbs {
  /** Día publicado al que corresponde (puede ser anterior al pedido: feriados, fines de semana). */
  fecha: string;
  compra: number;
  venta: number;
  fuente: string;
}

/**
 * Propone el tipo de cambio SBS del día (/api/v1/tipo-cambio). Nunca bloquea: si no responde,
 * devuelve null y la pantalla deja escribirlo a mano. Guarda lo consultado en memoria.
 */
@Injectable({ providedIn: 'root' })
export class TipoCambioService {
  private readonly api = inject(ApiService);
  private readonly cache = new Map<string, Promise<TipoCambioSbs | null>>();

  /** `fecha` AAAA-MM-DD; sin fecha, el de hoy. */
  sbs(fecha?: string): Promise<TipoCambioSbs | null> {
    const clave = /^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '') ? fecha! : 'hoy';
    let p = this.cache.get(clave);
    if (!p) {
      p = this.api
        .get<TipoCambioSbs>(clave === 'hoy' ? '/tipo-cambio' : `/tipo-cambio?fecha=${clave}`)
        .catch(() => {
          this.cache.delete(clave);
          return null;
        });
      this.cache.set(clave, p);
    }
    return p;
  }

  /** Venta SBS del día, o null. Es el que se usa para compras, gastos y el IGV. */
  async venta(fecha?: string): Promise<number | null> {
    return (await this.sbs(fecha))?.venta ?? null;
  }
}

/** "SBS 08/12: venta 3.485" para mostrar de dónde salió el número. */
export function textoTc(tc: TipoCambioSbs | null): string {
  if (!tc) return '';
  const [a, m, d] = tc.fecha.split('-');
  return `SBS del ${d}/${m}/${a}: compra ${tc.compra.toFixed(3)} · venta ${tc.venta.toFixed(3)}`;
}
