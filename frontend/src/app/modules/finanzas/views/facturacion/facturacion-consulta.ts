import { Component } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { Facturacion } from './facturacion';

/** Comprobantes electrónicos en el portal del contador: consulta y descarga de PDF, XML y constancia. */
@Component({
  selector: 'app-facturacion-consulta',
  imports: [Facturacion, ConfirmDialogModule],
  providers: [ConfirmationService],
  template: `
    <div class="lg">
      <header class="lg-hero">
        <div class="lg-hero__miga"><i class="pi pi-file-check"></i> Consulta</div>
        <h1 class="lg-hero__titulo">Comprobantes electrónicos</h1>
        <p class="lg-hero__sub">Facturas, boletas y notas emitidas a SUNAT.</p>
      </header>
      <div class="lg-cuerpo"><app-facturacion [soloConsulta]="true" /></div>
    </div>
    <p-confirmdialog [style]="{ width: 'min(28rem, 94vw)' }" />
  `,
})
export class FacturacionConsulta {}
