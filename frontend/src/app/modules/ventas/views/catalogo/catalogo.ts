import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { mensajeError } from '../../../../core/api/errores';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { dinero } from '../../../finanzas/utils/calculos';
import { CotizacionesStore } from '../../../servicios/services/cotizaciones-store.service';
import {
  CatalogoApi,
  TIPOS_PRODUCTO,
  type ProductoCatalogo,
} from '../../services/catalogo-api.service';
import {
  faltante,
  lineasDesdeCatalogo,
  monedaDeSeleccion,
  type Elegido,
} from '../../utils/catalogo';

/**
 * Catálogo para vender: qué hay, cuánto stock queda y a qué precio. El vendedor marca
 * cantidades y arma la cotización con un clic. No muestra costos de compra.
 */
@Component({
  selector: 'app-catalogo-ventas',
  imports: [FormsModule, DecimalPipe],
  templateUrl: './catalogo.html',
  styleUrl: './catalogo.scss',
})
export class CatalogoVentas implements OnInit {
  private readonly api = inject(CatalogoApi);
  private readonly cotizaciones = inject(CotizacionesStore);
  private readonly empresa = inject(EmpresaActualService);
  private readonly router = inject(Router);
  private readonly avisos = inject(MessageService);

  protected readonly tipos = TIPOS_PRODUCTO;
  protected readonly dinero = dinero;

  protected readonly productos = signal<ProductoCatalogo[]>([]);
  protected readonly cargando = signal(true);
  protected readonly sinAcceso = signal<string | null>(null);
  protected readonly texto = signal('');
  protected readonly soloStock = signal(false);
  /** Cantidad pedida por producto (lo que irá a la cotización). */
  protected readonly cantidades = signal<Record<string, number>>({});
  protected readonly creando = signal(false);

  /** Precio que se está corrigiendo (solo Ventas o Logística). */
  protected readonly editando = signal<string | null>(null);
  protected precioNuevo: number | null = null;
  protected monedaNueva: 'PEN' | 'USD' = 'PEN';
  protected readonly guardando = signal(false);

  /** El vendedor consulta precios; los fijan el coordinador de Ventas o Logística. */
  protected readonly fijaPrecios = computed(() => {
    this.empresa.actual();
    return this.empresa.puede('ventas') || this.empresa.puede('logistica');
  });

  protected readonly visibles = computed(() => {
    const t = this.texto().trim().toLowerCase();
    return this.productos()
      .filter((p) => !this.soloStock() || p.disponible > 0)
      .filter(
        (p) => !t || `${p.nombre} ${p.sku} ${p.marca} ${p.descripcion}`.toLowerCase().includes(t),
      );
  });

  protected readonly elegidos = computed<Elegido[]>(() => {
    const c = this.cantidades();
    return this.productos()
      .filter((p) => (c[p.id] ?? 0) > 0)
      .map((p) => ({ producto: p, cantidad: c[p.id] }));
  });
  /** Productos pedidos por encima del stock: hay que comprarlos (reventa). */
  protected readonly porComprar = computed(
    () => this.elegidos().filter((e) => faltante(e) > 0).length,
  );
  protected readonly moneda = computed(() => monedaDeSeleccion(this.elegidos()));
  protected readonly totalElegido = computed(() =>
    this.elegidos().reduce(
      (s, e) => s + Math.round(e.cantidad * (e.producto.precioVenta ?? 0) * 100) / 100,
      0,
    ),
  );

  async ngOnInit() {
    await this.cargar();
  }

  private async cargar() {
    this.cargando.set(true);
    try {
      this.productos.set(await this.api.listar());
      this.sinAcceso.set(null);
    } catch (e) {
      this.sinAcceso.set(mensajeError(e) ?? 'No se pudo cargar el catálogo. Revisa tu conexión.');
    } finally {
      this.cargando.set(false);
    }
  }

  protected cantidad(id: string): number | null {
    return this.cantidades()[id] ?? null;
  }

  protected pedir(id: string, valor: number | null) {
    const n = Number(valor);
    this.cantidades.update((c) => {
      const copia = { ...c };
      if (Number.isFinite(n) && n > 0) copia[id] = Math.round(n * 1000) / 1000;
      else delete copia[id];
      return copia;
    });
  }

  protected limpiar() {
    this.cantidades.set({});
  }

  protected async cotizar() {
    const elegidos = this.elegidos();
    const moneda = this.moneda();
    if (!elegidos.length || this.creando()) return;
    if (!moneda) {
      this.avisos.add({
        severity: 'warn',
        summary: 'Productos en soles y en dólares',
        detail:
          'Una cotización lleva una sola moneda. Arma una para los productos en soles y otra para los de dólares.',
        life: 7000,
      });
      return;
    }
    this.creando.set(true);
    try {
      const c = await this.cotizaciones.nueva('VENTA', lineasDesdeCatalogo(elegidos), moneda);
      void this.router.navigate(['/ventas/cotizaciones', c.id]);
    } catch (e) {
      this.avisos.add({
        severity: 'error',
        summary: 'No se pudo crear la cotización',
        detail: mensajeError(e) ?? 'Revisa tu conexión.',
        life: 6000,
      });
    } finally {
      this.creando.set(false);
    }
  }

  // ── Precio de venta (coordinador de Ventas o Logística) ──
  protected editarPrecio(p: ProductoCatalogo) {
    this.precioNuevo = p.precioVenta;
    this.monedaNueva = p.monedaVenta;
    this.editando.set(p.id);
  }

  protected async guardarPrecio(p: ProductoCatalogo) {
    if (this.guardando()) return;
    const precio =
      this.precioNuevo === null || (this.precioNuevo as unknown) === ''
        ? null
        : Number(this.precioNuevo);
    if (precio !== null && (!Number.isFinite(precio) || precio < 0)) {
      this.avisos.add({
        severity: 'warn',
        summary: 'Precio inválido',
        detail: 'Escribe un monto mayor o igual a cero, o déjalo vacío.',
        life: 4000,
      });
      return;
    }
    this.guardando.set(true);
    try {
      await this.api.fijarPrecio(p.id, precio, this.monedaNueva);
      this.productos.update((l) =>
        l.map((x) =>
          x.id === p.id ? { ...x, precioVenta: precio, monedaVenta: this.monedaNueva } : x,
        ),
      );
      this.editando.set(null);
    } catch (e) {
      this.avisos.add({
        severity: 'error',
        summary: 'No se guardó el precio',
        detail: mensajeError(e) ?? 'Revisa tu conexión.',
        life: 6000,
      });
    } finally {
      this.guardando.set(false);
    }
  }
}
