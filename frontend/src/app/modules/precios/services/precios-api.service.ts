import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';

export type Moneda = 'PEN' | 'USD';

/** Último precio que dio un proveedor por un producto. */
export interface PrecioCompra {
  productoId: string;
  producto: string;
  unidad: string;
  marca: string | null;
  proveedorId: string;
  proveedor: string;
  telefono: string | null;
  contacto: string | null;
  fecha: string;
  moneda: Moneda;
  precio: number;
  /** Precio de la vez anterior (para ver si subió o bajó). */
  anterior: number | null;
  veces: number;
  referencia: string;
}

/** A cuánto se le cotizó antes al cliente algo parecido. */
export interface PrecioVenta {
  descripcion: string;
  unidad: string;
  precio: number;
  moneda: Moneda;
  fecha: string;
  cotizacion: string;
  aprobada: boolean;
}

export interface Sugerencias {
  compras: PrecioCompra[];
  ventas: PrecioVenta[];
}

export interface PrecioHistorial {
  fecha: string;
  proveedor: string;
  telefono: string | null;
  moneda: Moneda;
  precio: number;
  origen: string;
}

/** Memoria de precios (/api/v1/precios). Guarda en el navegador lo ya buscado para no repetir. */
@Injectable({ providedIn: 'root' })
export class PreciosApi {
  private readonly api = inject(ApiService);
  private readonly cache = new Map<string, Promise<Sugerencias>>();

  sugeridos(texto: string): Promise<Sugerencias> {
    const clave = texto.trim().toLowerCase();
    let p = this.cache.get(clave);
    if (!p) {
      p = this.api.get<Sugerencias>(`/precios/sugeridos?texto=${encodeURIComponent(clave)}`).catch((e: unknown) => {
        this.cache.delete(clave);
        throw e;
      });
      this.cache.set(clave, p);
      if (this.cache.size > 200) this.cache.delete(this.cache.keys().next().value as string);
    }
    return p;
  }

  historial(productoId: string) {
    return this.api.get<PrecioHistorial[]>(`/precios/historial/${productoId}`);
  }

  async registrar(datos: { productoId: string; proveedorId: string; moneda: Moneda; precio: number; fecha?: string; nota?: string }) {
    await this.api.post<void>('/precios', datos);
    this.cache.clear(); // lo nuevo debe salir en la próxima búsqueda
  }
}

/** Variación en % entre el precio anterior y el actual (null si no hay anterior). */
export function variacion(actual: number, anterior: number | null): number | null {
  if (!anterior || anterior <= 0) return null;
  return Math.round(((actual - anterior) / anterior) * 1000) / 10;
}

/** Enlace de WhatsApp (Perú: agrega 51 si el número es de 9 dígitos). */
export function enlaceWhatsapp(telefono: string | null): string | null {
  const d = (telefono ?? '').replace(/\D/g, '');
  if (d.length < 9) return null;
  return `https://wa.me/${d.length === 9 ? '51' + d : d}`;
}
