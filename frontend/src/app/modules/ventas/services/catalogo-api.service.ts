import { inject, Injectable } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';

/** Producto del catálogo de ventas. Nunca trae el costo de compra. */
export interface ProductoCatalogo {
  id: string;
  sku: string;
  nombre: string;
  descripcion: string;
  tipo: 'repuesto' | 'gas_refrigerante' | 'herramienta' | 'insumo' | 'equipo';
  marca: string;
  unidad: string;
  /** Stock sumado de todos los almacenes. */
  disponible: number;
  /** null = precio a consultar. */
  precioVenta: number | null;
  monedaVenta: 'PEN' | 'USD';
}

export const TIPOS_PRODUCTO: Record<ProductoCatalogo['tipo'], string> = {
  repuesto: 'Repuesto',
  gas_refrigerante: 'Gas refrigerante',
  herramienta: 'Herramienta',
  insumo: 'Insumo',
  equipo: 'Equipo',
};

/** Catálogo para vender (/api/v1/operaciones/catalogo). */
@Injectable({ providedIn: 'root' })
export class CatalogoApi {
  private readonly api = inject(ApiService);

  listar() {
    return this.api.get<ProductoCatalogo[]>('/operaciones/catalogo');
  }

  /** Solo Ventas (coordinador) o Logística. `precio` null = a consultar. */
  fijarPrecio(id: string, precio: number | null, moneda: 'PEN' | 'USD') {
    return this.api.put<void>(`/operaciones/catalogo/${id}/precio`, { precio, moneda });
  }
}
