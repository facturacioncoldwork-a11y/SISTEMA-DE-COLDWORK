import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { SelectModule } from 'primeng/select';
import { mensajeError } from '../../../../core/api/errores';
import { PreciosApi, enlaceWhatsapp, variacion, type Moneda, type PrecioCompra, type PrecioHistorial } from '../../../precios/services/precios-api.service';
import { LogisticaStore } from '../../services/logistica-store.service';

const hoy = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);

/**
 * Memoria de precios de proveedores: busca un producto y ve quién lo cotizó, a cuánto, si subió y
 * a quién llamar. Cada orden de compra (también las importadas del PDF del proveedor) alimenta
 * este historial sola; lo que te dicen por teléfono o WhatsApp se anota aquí.
 */
@Component({
  selector: 'app-precios',
  imports: [FormsModule, SelectModule],
  template: `
    <div class="lg-toolbar">
      <span class="buscar">
        <i class="pi pi-search"></i>
        <input [ngModel]="texto()" (ngModelChange)="buscar($event)" placeholder="Busca un producto (ej. unidad condensadora 12HP)" aria-label="Buscar producto" />
      </span>
      <span class="espacio"></span>
      <button type="button" class="lg-cta" (click)="abrirNuevo()"><i class="pi pi-plus"></i> Anotar precio de un proveedor</button>
    </div>

    @if (nuevo()) {
      <section class="lg-card nuevo">
        <div class="lg-card__head"><div><h3>Anotar precio</h3><p>Lo que te cotizaron por teléfono o WhatsApp (sin IGV)</p></div></div>
        <form class="lg-form" (ngSubmit)="guardar()">
          <div class="full"><label for="p-prod">Producto</label>
            <p-select inputId="p-prod" [options]="store.productosActivos()" optionLabel="nombre" optionValue="id" [filter]="true" filterBy="nombre,sku" appendTo="body" placeholder="Elige el producto" [(ngModel)]="f.productoId" name="prod" />
          </div>
          <div class="full"><label for="p-prov">Proveedor</label>
            <p-select inputId="p-prov" [options]="store.proveedoresActivos()" optionLabel="razonSocial" optionValue="id" [filter]="true" appendTo="body" placeholder="Elige el proveedor" [(ngModel)]="f.proveedorId" name="prov" />
          </div>
          <div><label for="p-mon">Moneda</label><select id="p-mon" name="mon" [(ngModel)]="f.moneda"><option value="PEN">Soles</option><option value="USD">Dólares</option></select></div>
          <div><label for="p-pre">Precio unitario (sin IGV)</label><input id="p-pre" name="pre" type="number" min="0" step="0.01" [(ngModel)]="f.precio" /></div>
          <div><label for="p-fec">Fecha</label><input id="p-fec" name="fec" type="date" [max]="hoy" [(ngModel)]="f.fecha" /></div>
          <div><label for="p-not">Nota</label><input id="p-not" name="not" maxlength="200" placeholder="Ej. por WhatsApp, entrega 15 días" [(ngModel)]="f.nota" /></div>
          <div class="full lg-pie-dialogo">
            <button type="button" class="lg-cta lg-cta--suave" (click)="nuevo.set(false)">Cancelar</button>
            <button type="submit" class="lg-cta" [disabled]="guardando()"><i class="pi pi-check"></i> Guardar en el historial</button>
          </div>
        </form>
      </section>
    }

    <section class="lg-card lg-scroll">
      @if (texto().trim().length < 3) {
        <div class="lg-vacio"><i class="pi pi-tags"></i><h4>Escribe al menos 3 letras</h4><p>Cada orden de compra que registras (o importas del PDF del proveedor) queda aquí con su precio. Con el tiempo, al cotizar te sugiere precio y proveedor.</p></div>
      } @else if (buscando()) {
        <div class="lg-vacio"><i class="pi pi-spin pi-spinner"></i></div>
      } @else {
        <table class="lg-tabla">
          <thead><tr><th>Producto</th><th>Proveedor</th><th>Última vez</th><th class="num">Precio (sin IGV)</th><th class="num">Cambio</th><th class="num">Compras</th><th></th></tr></thead>
          <tbody>
            @for (c of resultados(); track c.productoId + c.proveedorId) {
              <tr class="clic" [class.sel]="elegido() === c.productoId" (click)="verHistorial(c)">
                <td><strong>{{ c.producto }}</strong><small class="sub">{{ c.marca || '' }} {{ c.unidad }}</small></td>
                <td>{{ c.proveedor }}<small class="sub">{{ c.contacto || '' }} {{ c.telefono || '' }}</small></td>
                <td>{{ fecha(c.fecha) }}<small class="sub">{{ c.referencia }}</small></td>
                <td class="num lg-mono">{{ simbolo(c.moneda) }} {{ num(c.precio) }}</td>
                <td class="num">
                  @if (cambio(c); as v) {
                    <span class="lg-chip" [class]="v > 0 ? 'agotado' : 'ok'">{{ v > 0 ? '▲ +' : '▼ ' }}{{ v }} %</span>
                  } @else { — }
                </td>
                <td class="num">{{ c.veces }}</td>
                <td class="acc">
                  @if (c.telefono) {
                    <a [href]="'tel:' + c.telefono" (click)="$event.stopPropagation()" title="Llamar"><i class="pi pi-phone"></i></a>
                    @if (whatsapp(c.telefono); as w) {
                      <a [href]="w" target="_blank" rel="noopener" (click)="$event.stopPropagation()" title="WhatsApp"><i class="pi pi-whatsapp"></i></a>
                    }
                  }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" class="vacia">Sin precios para "{{ texto() }}". Se llenará solo con tus órdenes de compra.</td></tr>
            }
          </tbody>
        </table>
      }
    </section>

    @if (historial().length) {
      <section class="lg-card lg-scroll">
        <div class="lg-card__head"><div><h3>Historial de {{ nombreElegido() }}</h3><p>Todas las veces que se cotizó o compró</p></div></div>
        <table class="lg-tabla">
          <thead><tr><th>Fecha</th><th>Proveedor</th><th>Origen</th><th class="num">Precio (sin IGV)</th></tr></thead>
          <tbody>
            @for (h of historial(); track $index) {
              <tr><td>{{ fecha(h.fecha) }}</td><td>{{ h.proveedor }}</td><td><small>{{ h.origen }}</small></td><td class="num lg-mono">{{ simbolo(h.moneda) }} {{ num(h.precio) }}</td></tr>
            }
          </tbody>
        </table>
      </section>
    }
  `,
  styles: `
    .buscar { display: flex; gap: 0.5rem; align-items: center; flex: 1; max-width: 32rem; padding: 0.5rem 0.8rem; border: 1px solid var(--lg-line); border-radius: 0.8rem; background: #fff; }
    .buscar input { border: 0; outline: 0; flex: 1; font: inherit; }
    .espacio { flex: 1; }
    .nuevo, .lg-scroll { margin-top: 1rem; }
    select, input[type='number'], input[type='date'], .lg-form input { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; }
    .sub { display: block; font-size: 0.74rem; color: var(--lg-muted); }
    .clic { cursor: pointer; }
    .sel td { background: #eff6ff; }
    .acc a { color: var(--lg-blue); padding: 0 0.3rem; }
    .vacia { color: var(--lg-muted); text-align: center; padding: 1.5rem; }
  `,
})
export class Precios implements OnInit {
  private readonly api = inject(PreciosApi);
  private readonly avisos = inject(MessageService);
  protected readonly store = inject(LogisticaStore);

  protected readonly hoy = hoy();
  protected readonly texto = signal('');
  protected readonly buscando = signal(false);
  protected readonly resultados = signal<PrecioCompra[]>([]);
  protected readonly elegido = signal<string | null>(null);
  protected readonly historial = signal<PrecioHistorial[]>([]);
  protected readonly nombreElegido = computed(() => this.resultados().find((r) => r.productoId === this.elegido())?.producto ?? '');
  protected readonly nuevo = signal(false);
  protected readonly guardando = signal(false);
  protected f = { productoId: '', proveedorId: '', moneda: 'PEN' as Moneda, precio: null as number | null, fecha: hoy(), nota: '' };
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  async ngOnInit() {
    await this.store.asegurar();
  }

  protected buscar(t: string) {
    this.texto.set(t);
    this.historial.set([]);
    if (this.temporizador) clearTimeout(this.temporizador);
    if (t.trim().length < 3) return this.resultados.set([]);
    this.buscando.set(true);
    this.temporizador = setTimeout(async () => {
      try {
        this.resultados.set((await this.api.sugeridos(t)).compras);
      } catch {
        this.resultados.set([]);
      } finally {
        this.buscando.set(false);
      }
    }, 350);
  }

  protected async verHistorial(c: PrecioCompra) {
    this.elegido.set(c.productoId);
    this.historial.set(await this.api.historial(c.productoId).catch(() => []));
  }

  protected abrirNuevo() {
    this.f = { productoId: '', proveedorId: '', moneda: this.store.moneda(), precio: null, fecha: hoy(), nota: '' };
    this.nuevo.set(true);
  }

  protected async guardar() {
    if (!this.f.productoId || !this.f.proveedorId || !this.f.precio || this.f.precio <= 0) {
      this.avisos.add({ severity: 'warn', summary: 'Falta un dato', detail: 'Elige el producto, el proveedor y el precio.', life: 4000 });
      return;
    }
    this.guardando.set(true);
    try {
      await this.api.registrar({ ...this.f, precio: this.f.precio, nota: this.f.nota.trim() || undefined });
      this.avisos.add({ severity: 'success', summary: 'Precio guardado', detail: 'Ya aparece como sugerencia al cotizar.', life: 3500 });
      this.nuevo.set(false);
      if (this.texto().trim().length >= 3) this.buscar(this.texto());
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo guardar', detail: mensajeError(e) ?? '', life: 5000 });
    } finally {
      this.guardando.set(false);
    }
  }

  protected cambio(c: PrecioCompra) {
    return variacion(Number(c.precio), c.anterior === null ? null : Number(c.anterior));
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
}
