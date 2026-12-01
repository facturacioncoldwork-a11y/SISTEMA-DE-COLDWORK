import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { PreciosApi, enlaceWhatsapp, variacion, type Moneda, type PrecioCompra, type PrecioVenta, type Sugerencias } from '../../services/precios-api.service';

export interface Eleccion {
  descripcion?: string;
  unidad?: string;
  /** Costo interno (precio del proveedor). */
  costo?: number;
  /** Precio de venta al cliente. */
  precio?: number;
}

/**
 * Panel que aparece al escribir una descripción: lo que cotizaron los proveedores (último precio,
 * si subió, a quién llamar) y a cuánto se le cotizó antes al cliente. "Usar" llena la línea.
 */
@Component({
  selector: 'app-sugerencias-precio',
  template: `
    @if (activo() && (s().compras.length || s().ventas.length)) {
      <div class="panel" (mousedown)="$event.preventDefault()">
        @if (s().compras.length) {
          <p class="titulo"><i class="pi pi-truck"></i> Lo que cotizaron los proveedores</p>
          @for (c of s().compras; track c.productoId + c.proveedorId) {
            <div class="fila">
              <div class="info">
                <b>{{ c.producto }}</b>
                <small>{{ c.proveedor }} · {{ fecha(c.fecha) }} · {{ c.veces }} {{ c.veces === 1 ? 'vez' : 'veces' }}</small>
              </div>
              <div class="monto">
                <b>{{ simbolo(c.moneda) }} {{ num(c.precio) }}</b>
                @if (cambio(c); as v) {
                  <small [class.sube]="v > 0" [class.baja]="v < 0">{{ v > 0 ? '▲' : '▼' }} {{ v > 0 ? '+' : '' }}{{ v }} %</small>
                }
              </div>
              <div class="acciones">
                @if (c.telefono) {
                  <a [href]="'tel:' + c.telefono" title="Llamar a {{ c.contacto || c.proveedor }}"><i class="pi pi-phone"></i></a>
                  @if (whatsapp(c.telefono); as w) {
                    <a [href]="w" target="_blank" rel="noopener" title="WhatsApp"><i class="pi pi-whatsapp"></i></a>
                  }
                }
                <button type="button" (click)="usarCompra(c)" [title]="c.moneda === moneda() ? 'Usar como costo' : 'Otra moneda: solo copia la descripción'">Usar</button>
              </div>
            </div>
          }
        }
        @if (s().ventas.length) {
          <p class="titulo"><i class="pi pi-file-edit"></i> Ya se cotizó al cliente</p>
          @for (v of s().ventas; track $index) {
            <div class="fila">
              <div class="info">
                <b>{{ v.descripcion }}</b>
                <small>{{ v.cotizacion }} · {{ fecha(v.fecha) }}{{ v.aprobada ? ' · aprobada' : '' }}</small>
              </div>
              <div class="monto"><b>{{ simbolo(v.moneda) }} {{ num(v.precio) }}</b></div>
              <div class="acciones"><button type="button" (click)="usarVenta(v)">Usar</button></div>
            </div>
          }
        }
      </div>
    }
  `,
  styles: `
    :host { position: relative; display: block; }
    .panel { position: absolute; z-index: 30; top: 0.2rem; left: 0; width: min(36rem, 92vw); max-height: 22rem; overflow: auto;
      background: #fff; border: 1px solid var(--lg-line); border-radius: 0.8rem; box-shadow: 0 18px 40px -18px rgb(15 23 42 / 0.35); padding: 0.4rem; }
    .titulo { margin: 0.3rem 0.4rem; font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--lg-muted); }
    .fila { display: grid; grid-template-columns: 1fr auto auto; gap: 0.6rem; align-items: center; padding: 0.4rem; border-radius: 0.55rem; }
    .fila:hover { background: var(--lg-soft); }
    .info { min-width: 0; display: grid; }
    .info b { font-size: 0.82rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .info small, .monto small { font-size: 0.72rem; color: var(--lg-muted); }
    .monto { display: grid; justify-items: end; font-size: 0.82rem; white-space: nowrap; }
    .sube { color: #dc2626 !important; }
    .baja { color: #059669 !important; }
    .acciones { display: flex; gap: 0.3rem; align-items: center; }
    .acciones a { color: var(--lg-blue); padding: 0.2rem; }
    .acciones button { border: 0; border-radius: 0.45rem; padding: 0.28rem 0.6rem; font: inherit; font-size: 0.76rem; font-weight: 600; cursor: pointer; color: #fff; background: var(--lg-blue); }
  `,
})
export class SugerenciasPrecio {
  private readonly api = inject(PreciosApi);

  readonly texto = input('');
  readonly moneda = input<Moneda>('PEN');
  /** Solo se muestra mientras se escribe en esa línea. */
  readonly activo = input(false);
  readonly elegir = output<Eleccion>();

  protected readonly s = signal<Sugerencias>({ compras: [], ventas: [] });
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private pedido = 0;

  constructor() {
    // Busca 350 ms después de la última tecla (no una petición por letra)
    effect(() => {
      const t = this.texto().trim();
      const activo = this.activo();
      untracked(() => {
        if (this.temporizador) clearTimeout(this.temporizador);
        if (!activo || t.length < 3) return this.s.set({ compras: [], ventas: [] });
        const n = ++this.pedido;
        this.temporizador = setTimeout(() => {
          void this.api
            .sugeridos(t)
            .then((r) => n === this.pedido && this.s.set(r))
            .catch(() => n === this.pedido && this.s.set({ compras: [], ventas: [] }));
        }, 350);
      });
    });
  }

  protected cambio(c: PrecioCompra) {
    return variacion(c.precio, c.anterior);
  }
  protected whatsapp(t: string) {
    return enlaceWhatsapp(t);
  }
  protected simbolo(m: Moneda) {
    return m === 'USD' ? 'US$' : 'S/';
  }
  protected num(n: number) {
    return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  protected fecha(f: string) {
    return f.split('-').reverse().join('/');
  }

  protected usarCompra(c: PrecioCompra) {
    this.elegir.emit({ descripcion: c.producto, unidad: c.unidad, costo: c.moneda === this.moneda() ? Number(c.precio) : undefined });
  }

  protected usarVenta(v: PrecioVenta) {
    this.elegir.emit({ descripcion: v.descripcion, unidad: v.unidad, precio: v.moneda === this.moneda() ? Number(v.precio) : undefined });
  }
}
