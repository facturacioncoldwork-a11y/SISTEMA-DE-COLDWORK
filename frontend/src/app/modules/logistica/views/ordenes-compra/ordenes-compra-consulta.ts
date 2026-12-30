import { Component } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { OrdenesCompra } from './ordenes-compra';

/**
 * Órdenes de compra fuera del módulo de Logística: para el permiso puntual "Órdenes".
 * Misma pantalla; quien no es de Logística solo consulta (sin crear, editar ni anular).
 */
@Component({
  selector: 'app-ordenes-compra-consulta',
  imports: [OrdenesCompra, ConfirmDialogModule],
  providers: [ConfirmationService],
  template: `
    <div class="lg">
      <header class="lg-hero">
        <div class="lg-hero__miga"><i class="pi pi-file-edit"></i> Consulta</div>
        <h1 class="lg-hero__titulo">Órdenes de compra</h1>
        <p class="lg-hero__sub">Consulta de las órdenes de compra de la empresa.</p>
      </header>
      <div class="lg-cuerpo"><app-ordenes-compra /></div>
    </div>
    <p-confirmdialog [style]="{ width: 'min(28rem, 94vw)' }" />
  `,
})
export class OrdenesCompraConsulta {}
