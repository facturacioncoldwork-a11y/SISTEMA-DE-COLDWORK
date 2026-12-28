import { Component, computed, ElementRef, HostListener, inject, output, signal, viewChild } from '@angular/core';
import { LogisticaStore } from '../../../modules/logistica/services/logistica-store.service';
import { LogisticaVivo } from '../../../modules/logistica/services/logistica-vivo.service';

export interface Destino {
  ruta: string;
  params?: Record<string, string>;
}
interface Resultado extends Destino {
  id: string;
  titulo: string;
  detalle: string;
}

/** Buscador de la barra: productos, órdenes de compra y proveedores a la vez. */
@Component({
  selector: 'app-buscador-logistica',
  template: `
    <div class="caja" role="search">
      <input
        #campo
        type="search"
        autocomplete="off"
        placeholder="Buscar producto, orden o proveedor"
        aria-label="Buscar producto, orden o proveedor"
        [value]="texto()"
        (input)="texto.set(campo.value); abierto.set(true)"
        (focus)="abierto.set(true)"
        (keydown.enter)="elegir(resultados()[0])"
        (keydown.escape)="abierto.set(false)"
      />
      <button type="button" aria-label="Buscar" (click)="campo.focus()"><i class="pi pi-search"></i></button>
    </div>
    @if (abierto() && texto().trim()) {
      <div class="resultados">
        @for (r of resultados(); track r.id) {
          <button type="button" (click)="elegir(r)">
            {{ r.titulo }}<small>{{ r.detalle }}</small>
          </button>
        } @empty {
          <p>No encontré nada con ese nombre.</p>
        }
      </div>
    }
  `,
  styleUrl: './buscador.scss',
})
export class BuscadorLogistica {
  private readonly store = inject(LogisticaStore);
  private readonly vivo = inject(LogisticaVivo);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');

  readonly ir = output<Destino>();
  protected readonly texto = signal('');
  protected readonly abierto = signal(false);

  protected readonly resultados = computed<Resultado[]>(() => {
    const t = normal(this.texto().trim());
    if (!t) return [];
    const hay = (...partes: (string | null)[]) => normal(partes.join(' ')).includes(t);
    return [
      ...this.store
        .productosActivos()
        .filter((p) => hay(p.nombre, p.sku, p.marca))
        .slice(0, 4)
        .map((p) => ({
          id: p.id,
          titulo: p.nombre,
          detalle: `Producto, hay ${p.stockTotal} ${p.unidad}`,
          ruta: '/logistica/inventario',
          params: { buscar: p.sku },
        })),
      ...this.vivo
        .ordenes()
        .filter((o) => hay(o.codigo, o.proveedor.razonSocial, o.cliente))
        .slice(0, 3)
        .map((o) => ({
          id: o.id,
          titulo: o.codigo,
          detalle: `Orden a ${o.proveedor.razonSocial}`,
          ruta: '/logistica/ordenes-compra',
          params: { ver: o.id },
        })),
      ...this.store
        .proveedoresActivos()
        .filter((p) => hay(p.razonSocial, p.numeroDocumento))
        .slice(0, 2)
        .map((p) => ({
          id: p.id,
          titulo: p.razonSocial,
          detalle: 'Proveedor',
          ruta: '/logistica/proveedores',
          params: { buscar: p.numeroDocumento },
        })),
    ];
  });

  protected elegir(r: Resultado | undefined) {
    if (!r) return;
    this.texto.set('');
    this.abierto.set(false);
    this.campo().nativeElement.blur();
    this.ir.emit({ ruta: r.ruta, params: r.params });
  }

  @HostListener('document:click', ['$event'])
  protected fuera(e: MouseEvent) {
    if (!this.raiz.nativeElement.contains(e.target as Node)) this.abierto.set(false);
  }
}

/** Sin tildes ni mayúsculas, para que "tuberia" encuentre "Tubería". */
function normal(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
