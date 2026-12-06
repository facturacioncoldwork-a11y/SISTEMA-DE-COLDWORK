import { Component, computed, inject, input, signal } from '@angular/core';
import { ConfigEmpresaService } from '../../../modules/configuracion/services/config-empresa.service';
import { LOGO_POR_DEFECTO } from '../../utils/logo-empresa';

/**
 * Logo de la empresa: el que subió en Sistema → Configuración o, si no subió ninguno, el de
 * COLDWORK. Va sobre una "pastilla" blanca para que se lea igual sobre fondos oscuros.
 * El mismo logo sale en todos los PDF (cotizaciones, órdenes de compra, informes, guías).
 */
@Component({
  selector: 'app-logo',
  template: `
    <span class="pastilla" [class.plano]="plano()" [style.height]="alto()">
      @if (!config.logoListo()) {
        <!-- Aún no se sabe qué logo tiene la empresa: espacio vacío en vez de un logo equivocado -->
        <span class="espera" aria-hidden="true"></span>
      } @else if (src(); as s) {
        <img
          [src]="s"
          alt="Logo de la empresa"
          (error)="fallo(s)"
          (load)="cargo.set(true)"
          [class.visible]="cargo()"
          draggable="false"
        />
      } @else {
        <b>COLD WORK</b>
      }
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    .pastilla {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: #fff;
      border-radius: 0.8rem;
      padding: 0.35rem 0.7rem;
      box-shadow: 0 6px 18px -8px rgb(0 0 0 / 0.45);
    }
    .pastilla.plano {
      background: transparent;
      box-shadow: none;
      padding: 0;
    }
    img {
      height: 100%;
      width: auto;
      max-width: 100%;
      object-fit: contain;
      display: block;
      opacity: 0;
      transition: opacity 0.2s;
    }
    img.visible {
      opacity: 1;
    }
    .espera {
      display: block;
      height: 100%;
      width: 6rem;
    }
    b {
      color: #0a4a9c;
      letter-spacing: 0.06em;
      font-size: 1.1rem;
    }
  `,
})
export class Logo {
  protected readonly config = inject(ConfigEmpresaService);
  /** La imagen ya terminó de bajar (aparece suave, sin saltos). */
  protected readonly cargo = signal(false);
  /** Alto total, ej. '2.6rem'. */
  readonly alto = input('2.6rem');
  /** Sin fondo blanco (para fondos claros). */
  readonly plano = input(false);

  private readonly fallidos = signal<string[]>([]);
  /** Logo de la empresa; si no carga, el de COLDWORK; si tampoco, el nombre. */
  protected readonly src = computed(
    () =>
      [this.config.logoUrl(), LOGO_POR_DEFECTO].find(
        (s): s is string => !!s && !this.fallidos().includes(s),
      ) ?? null,
  );

  protected fallo(s: string) {
    this.fallidos.update((l) => [...l, s]);
  }
}
