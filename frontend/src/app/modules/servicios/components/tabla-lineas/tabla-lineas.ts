import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { dinero } from '../../../finanzas/utils/calculos';
import { SugerenciasPrecio, type Eleccion } from '../../../precios/components/sugerencias-precio/sugerencias-precio';
import type { LineaCot } from '../../models/cotizacion.model';
import { totalLinea } from '../../utils/cotizacion';

export const UNIDADES = ['UND.', 'GLB.', 'SERV.', 'M', 'M2', 'ML', 'KG', 'JGO.', 'SIS.', 'PAQ.', 'UNIDAD'];

/**
 * Tabla editable de líneas (un área simple o un grupo del detalle). Cada fila puede ser:
 *  · partida (descripción, unidad, cantidad, precio; sin precio = informativa, no suma), o
 *  · texto ("Incluye:", "Compresor Bitzer"…), con negrita y sangría como en el Excel.
 * Al escribir la descripción sugiere precios de proveedores y de cotizaciones anteriores.
 */
@Component({
  selector: 'app-tabla-lineas',
  imports: [FormsModule, SugerenciasPrecio],
  template: `
    <table class="lineas">
      <thead>
        <tr>
          <th>Descripción</th><th class="u">Unidad</th><th class="n">Cant.</th><th class="p">P. unitario</th>
          @if (verCostos()) { <th class="p interno-col">Costo unit.</th> }
          <th class="p">Total</th><th class="acc"></th>
        </tr>
      </thead>
      <tbody>
        @for (l of lineas(); track l.id; let i = $index) {
          <tr [class.texto-fila]="l.tipo === 'texto'">
            @if (editable()) {
              <td [attr.colspan]="l.tipo === 'texto' ? (verCostos() ? 6 : 5) : 1">
                <div class="desc" [style.padding-left.rem]="(l.sangria || 0) * 1.2">
                  <input [ngModel]="l.descripcion" (ngModelChange)="cambiar(i, { descripcion: $event })" [class.negrita]="l.negrita"
                    [placeholder]="l.tipo === 'texto' ? 'Texto (ej. Incluye:)' : 'Descripción (te sugiero precios al escribir)'" [title]="l.descripcion"
                    (focus)="activa.set(l.id)" (blur)="activa.set(null)" autocomplete="off" />
                  @if (l.tipo !== 'texto') {
                    <app-sugerencias-precio [texto]="l.descripcion" [moneda]="moneda()" [activo]="activa() === l.id" (elegir)="usar(i, $event)" />
                  }
                </div>
              </td>
              @if (l.tipo !== 'texto') {
                <td class="u" data-etq="Unidad">
                  <select [ngModel]="l.unidad" (ngModelChange)="cambiar(i, { unidad: $event })" aria-label="Unidad">
                    @for (u of unidades; track u) { <option [value]="u">{{ u }}</option> }
                    @if (!unidades.includes(l.unidad)) { <option [value]="l.unidad">{{ l.unidad }}</option> }
                  </select>
                </td>
                <td class="n" data-etq="Cant."><input type="number" min="0" step="any" [ngModel]="l.cantidad" (ngModelChange)="cambiar(i, { cantidad: +$event })" aria-label="Cantidad" /></td>
                <td class="p" data-etq="P. unitario"><input type="number" min="0" step="any" [ngModel]="l.precio" (ngModelChange)="cambiar(i, { precio: +$event })" aria-label="Precio unitario" /></td>
                @if (verCostos()) {
                  <td class="p interno-col" data-etq="Costo"><input type="number" min="0" step="0.01" [ngModel]="l.costo" (ngModelChange)="cambiar(i, { costo: $event === '' ? null : +$event })" aria-label="Costo" /></td>
                }
                <td class="p total" data-etq="Total">{{ l.precio ? fmt(total(l)) : '' }}</td>
              }
              <td class="acc">
                <span class="herr">
                  <button type="button" [class.on]="l.negrita" (click)="cambiar(i, { negrita: !l.negrita })" title="Negrita" aria-label="Negrita"><b>N</b></button>
                  <button type="button" (click)="cambiar(i, { sangria: ((l.sangria || 0) + 1) % 3 })" title="Sangría" aria-label="Sangría"><i class="pi pi-arrow-right"></i></button>
                  <button type="button" (click)="quitar(i)" title="Quitar" aria-label="Quitar línea"><i class="pi pi-times"></i></button>
                </span>
              </td>
            } @else {
              <td class="texto" [attr.colspan]="l.tipo === 'texto' ? (verCostos() ? 6 : 5) : 1" [class.negrita]="l.negrita" [style.padding-left.rem]="0.5 + (l.sangria || 0) * 1.2">{{ l.descripcion }}</td>
              @if (l.tipo !== 'texto') {
                <td class="u">{{ l.unidad }}</td>
                <td class="n">{{ l.cantidad }}</td>
                <td class="p">{{ l.precio ? fmt(l.precio) : '' }}</td>
                @if (verCostos()) {
                  <td class="p interno-col">{{ l.costo === null || l.costo === undefined ? '—' : fmt(l.costo) }}</td>
                }
                <td class="p total" data-etq="Total">{{ l.precio ? fmt(total(l)) : '' }}</td>
              }
              <td class="acc"></td>
            }
          </tr>
        }
      </tbody>
      @if (editable()) {
        <tfoot>
          <tr>
            <td [attr.colspan]="verCostos() ? 7 : 6">
              <button type="button" class="enlace" (click)="agregar('item')"><i class="pi pi-plus"></i> Partida</button>
              <button type="button" class="enlace" (click)="agregar('texto')"><i class="pi pi-align-left"></i> Texto</button>
            </td>
          </tr>
        </tfoot>
      }
    </table>
  `,
  styles: `
    .lineas { width: 100%; border-collapse: collapse; font-size: 0.86rem; table-layout: fixed; }
    th { text-align: left; font-size: 0.74rem; color: var(--lg-muted); font-weight: 600; padding: 0.35rem; border-bottom: 1px solid var(--lg-line); }
    td { padding: 0.2rem 0.3rem; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    .u { width: 6.5rem; } .n { width: 5rem; } .p { width: 8rem; text-align: right; } .acc { width: 5.4rem; text-align: right; }
    input, select { width: 100%; padding: 0.38rem 0.45rem; border: 1px solid var(--lg-line); border-radius: 0.45rem; font: inherit; background: #fff; }
    .p input { text-align: right; }
    .negrita { font-weight: 700; }
    .texto-fila input { border-style: dashed; background: #fafcff; }
    .total { font-variant-numeric: tabular-nums; font-weight: 600; }
    .interno-col { background: #fffbeb; }
    .texto { white-space: pre-wrap; }
    .herr { display: inline-flex; gap: 0.1rem; }
    .herr button { border: 0; background: transparent; cursor: pointer; color: var(--lg-muted); padding: 0.2rem 0.3rem; border-radius: 0.35rem; font: inherit; font-size: 0.78rem; }
    .herr button:hover, .herr button.on { background: var(--lg-soft); color: var(--lg-ink); }
    .enlace { border: 0; background: transparent; color: var(--lg-blue); cursor: pointer; font: inherit; font-size: 0.82rem; margin-right: 0.8rem; padding: 0.35rem 0; }
    /* Espacio angosto (celular o panel estrecho): cada fila como tarjeta, nada se encima */
    :host { display: block; container-type: inline-size; }
    @container (max-width: 760px) {
      .lineas, .lineas tbody, .lineas tfoot { display: block; }
      .lineas thead { display: none; }
      .lineas tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.35rem 0.5rem; padding: 0.55rem 0.2rem; border-bottom: 1px solid var(--lg-line); }
      .lineas td { display: block; width: auto; border: 0; padding: 0; text-align: left; }
      .lineas td:first-child, .lineas td.acc { grid-column: 1 / -1; }
      .lineas td.acc { text-align: right; }
      .lineas td[data-etq]::before { content: attr(data-etq); display: block; font-size: 0.7rem; color: var(--lg-muted); margin-bottom: 0.15rem; }
      .lineas td.total { align-self: end; padding-bottom: 0.4rem; }
      .lineas tfoot tr { display: block; border: 0; }
    }  `,
})
export class TablaLineas {
  readonly lineas = input.required<LineaCot[]>();
  readonly editable = input(false);
  readonly verCostos = input(false);
  readonly moneda = input<'PEN' | 'USD'>('PEN');
  readonly cambio = output<LineaCot[]>();
  /** Se usó un costo sugerido (el editor muestra la columna de costos). */
  readonly costoSugerido = output<void>();

  protected readonly unidades = UNIDADES;
  protected readonly activa = signal<string | null>(null);
  protected readonly total = totalLinea;

  protected fmt(n: number) {
    return dinero(n, this.moneda());
  }

  protected cambiar(i: number, cambios: Partial<LineaCot>) {
    this.cambio.emit(this.lineas().map((l, j) => (j === i ? { ...l, ...cambios } : l)));
  }

  protected agregar(tipo: 'item' | 'texto') {
    const nueva: LineaCot =
      tipo === 'texto'
        ? { id: crypto.randomUUID(), descripcion: '', unidad: '', cantidad: 0, precio: 0, tipo: 'texto', sangria: 1 }
        : { id: crypto.randomUUID(), descripcion: '', unidad: 'UND.', cantidad: 1, precio: 0, costo: null };
    this.cambio.emit([...this.lineas(), nueva]);
  }

  protected quitar(i: number) {
    this.cambio.emit(this.lineas().filter((_, j) => j !== i));
  }

  /** Llena la línea con lo elegido de la memoria de precios (unidad solo si es una conocida). */
  protected usar(i: number, e: Eleccion) {
    const unidad = e.unidad ? UNIDADES.find((u) => u.replace('.', '') === e.unidad!.toUpperCase().replace('.', '')) : undefined;
    this.cambiar(i, {
      ...(e.descripcion ? { descripcion: e.descripcion } : {}),
      ...(unidad ? { unidad } : {}),
      ...(e.costo !== undefined ? { costo: e.costo } : {}),
      ...(e.precio !== undefined ? { precio: e.precio } : {}),
    });
    if (e.costo !== undefined) this.costoSugerido.emit();
    this.activa.set(null);
  }
}
