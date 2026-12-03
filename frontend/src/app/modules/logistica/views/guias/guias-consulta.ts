import { Component } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { Guias } from './guias';

/**
 * Guías de remisión fuera del módulo de Logística: para el resto del equipo y el portal del contador.
 * Misma pantalla; quien no es de Logística solo consulta y descarga.
 */
@Component({
  selector: 'app-guias-consulta',
  imports: [Guias, ConfirmDialogModule],
  providers: [ConfirmationService],
  template: `
    <div class="lg">
      <header class="lg-hero">
        <div class="lg-hero__miga"><i class="pi pi-truck"></i> Consulta</div>
        <h1 class="lg-hero__titulo">Guías de remisión</h1>
        <p class="lg-hero__sub">Guías de remisión electrónicas emitidas a SUNAT.</p>
      </header>
      <div class="lg-cuerpo"><app-guias /></div>
    </div>
    <p-confirmdialog [style]="{ width: 'min(28rem, 94vw)' }" />
  `,
})
export class GuiasConsulta {}
