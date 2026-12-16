import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { mensajeError } from '../../../../core/api/errores';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { nombrePeriodo, Periodo, rangoPeriodo } from '../../../../shared/components/periodo/periodo';
import type { Comprobante, Pendiente } from '../../../finanzas/models/finanzas.model';
import { FinanzasApi } from '../../../finanzas/services/finanzas-api.service';
import { dinero } from '../../../finanzas/utils/calculos';
import { descargarCsv } from '../../../finanzas/utils/csv';
import { CATEGORIAS, mejoresClientes } from '../../utils/mejores-clientes';

/**
 * Mejores clientes: quiénes compran más en el mes o el año, cuánto pesan en la venta y si
 * pagan al día. Sale de las ventas registradas, así coincide con Finanzas.
 */
@Component({
  selector: 'app-mejores-clientes',
  imports: [RouterLink, Periodo],
  templateUrl: './mejores-clientes.html',
  styleUrl: './mejores-clientes.scss',
})
export class MejoresClientes {
  private readonly api = inject(FinanzasApi);
  private readonly empresa = inject(EmpresaActualService);

  protected readonly anio = signal(new Date().getFullYear());
  protected readonly mes = signal(0);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly ventas = signal<Comprobante[]>([]);
  private readonly pendientes = signal<Pendiente[]>([]);

  protected readonly categorias = CATEGORIAS;
  protected readonly dinero = dinero;
  protected readonly titulo = computed(() => nombrePeriodo(this.anio(), this.mes()));
  protected readonly ranking = computed(() => mejoresClientes(this.ventas(), this.pendientes()));
  protected readonly principales = computed(() => this.ranking().clientes.filter((c) => c.categoria === 'principal'));
  protected readonly partePrincipales = computed(() => this.principales().reduce((s, c) => s + c.parte, 0));
  protected readonly vencido = computed(() => this.ranking().clientes.reduce((s, c) => s + c.vencido, 0));
  protected readonly conAtraso = computed(() => this.ranking().clientes.filter((c) => c.vencido > 0).length);

  constructor() {
    effect(() => {
      const id = this.empresa.id();
      const { desde, hasta } = rangoPeriodo(this.anio(), this.mes());
      if (id) untracked(() => void this.cargar(desde, hasta));
    });
  }

  private pedido = 0;

  protected recargar() {
    const { desde, hasta } = rangoPeriodo(this.anio(), this.mes());
    void this.cargar(desde, hasta);
  }

  private async cargar(desde: string, hasta: string) {
    const turno = ++this.pedido;
    this.cargando.set(true);
    this.error.set(null);
    this.ventas.set([]);
    this.pendientes.set([]);
    try {
      const [v, p] = await Promise.all([this.api.comprobantes('venta', desde, hasta), this.api.pendientes('venta')]);
      if (turno !== this.pedido) return;
      this.ventas.set(v);
      this.pendientes.set(p);
    } catch (e) {
      if (turno === this.pedido) this.error.set(mensajeError(e) ?? 'Revisa tu conexión.');
    } finally {
      if (turno === this.pedido) this.cargando.set(false);
    }
  }

  protected parte(v: number) {
    return v > 0 && v < 1 ? 'menos de 1 %' : `${Math.round(v)} %`;
  }
  protected fechaPe(f: string) {
    return f ? f.split('-').reverse().join('/') : '—';
  }

  protected exportar() {
    descargarCsv(
      this.ranking().clientes.map((c) => ({
        Puesto: c.puesto,
        Cliente: c.nombre,
        Documento: c.documento,
        'Comprado S/ (sin IGV)': c.comprado,
        '% de la venta': Math.round(c.parte * 10) / 10,
        Compras: c.compras,
        'Última compra': this.fechaPe(c.ultima),
        'Debe hoy S/': c.debe,
        'Vencido S/': c.vencido,
        'Días de atraso': c.diasAtraso,
        Tipo: CATEGORIAS[c.categoria].nombre,
      })),
      `mejores-clientes-${this.anio()}${this.mes() ? '-' + String(this.mes()).padStart(2, '0') : ''}.csv`,
    );
  }
}
