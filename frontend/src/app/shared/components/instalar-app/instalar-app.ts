import { Component, inject, signal } from '@angular/core';
import { InstalacionService } from '../../../core/pwa/instalacion.service';

/**
 * Botón discreto para instalar la app sin cerrar sesión. Solo aparece si se puede ofrecer y
 * desaparece cuando ya se usa instalada. En iPhone muestra cómo hacerlo (Compartir -> Agregar a inicio).
 */
@Component({
  selector: 'app-instalar-app',
  template: `
    @if (svc.sePuedeOfrecer()) {
      <div class="instalar">
        <button type="button" class="ofrecer" (click)="accion()">
          <i class="pi pi-download"></i> Instalar app
        </button>
        @if (hint()) {
          <p class="pista">
            En tu iPhone: toca <i class="pi pi-upload"></i> <b>Compartir</b> y luego
            <b>Agregar a pantalla de inicio</b>.
          </p>
        }
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .instalar {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
      }
      .ofrecer {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        width: 100%;
        padding: 0.5rem 0.6rem;
        border: 0;
        border-radius: 0.5rem;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
      }
      .ofrecer:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }
      .pista {
        margin: 0 0.2rem;
        font-size: 0.78rem;
        line-height: 1.35;
        opacity: 0.8;
      }
      .pista i {
        font-size: 0.8rem;
      }
    `,
  ],
})
export class InstalarApp {
  protected readonly svc = inject(InstalacionService);
  protected readonly hint = signal(false);

  protected async accion() {
    // iPhone no tiene instalador automático: se muestran las instrucciones.
    if (this.svc.esIphone() && !this.svc.conEvento()) {
      this.hint.update((v) => !v);
      return;
    }
    await this.svc.instalar();
  }
}
