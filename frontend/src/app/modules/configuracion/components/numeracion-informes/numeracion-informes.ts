import { Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { mensajeError } from '../../../../core/api/errores';
import { ApiService } from '../../../../core/api/services/api.service';

/** Lo que devuelve /operaciones/informes/numeracion (año en curso). */
export interface EstadoNumeracion {
  anio: number;
  /** Último número usado este año, en el sistema o fuera de él (Word). */
  ultimo: number;
  /** El que recibirá la próxima orden que se cierre: '0016-2026'. */
  siguiente: string;
  /** Informes cerrados en el sistema este año. */
  enSistema: number;
}

/**
 * Número de informe técnico por año (N.° 0016-2026). Lo pone la base de datos al cerrar cada orden.
 * Aquí se indica, una vez, el último informe que la empresa hizo fuera del sistema este año, para
 * seguir esa serie sin repetir números que los clientes ya tienen. Solo puede subir.
 */
@Component({
  selector: 'app-numeracion-informes',
  imports: [FormsModule],
  template: `
    <section class="lg-card">
      <div class="lg-card__head">
        <div><h3>Informes de servicio</h3><p>Cada orden cerrada recibe su número de informe del año</p></div>
      </div>
      @if (datos(); as n) {
        <dl>
          <dt>Siguiente informe</dt><dd><strong class="lg-mono">N.° {{ n.siguiente }}</strong></dd>
          <dt>Hechos en {{ n.anio }}</dt><dd>{{ n.ultimo }} en total · {{ n.enSistema }} en el sistema</dd>
        </dl>
        @if (puedeEditar()) {
          <form class="lg-form" (ngSubmit)="guardar()" autocomplete="off">
            <div class="full">
              <label for="n-ult">Último informe que hicieron fuera del sistema este año (en Word)</label>
              <input id="n-ult" name="ult" type="number" inputmode="numeric" min="0" max="99999" step="1" [(ngModel)]="ultimo" />
            </div>
            @if (error(); as er) { <p class="full error"><i class="pi pi-exclamation-circle"></i> {{ er }}</p> }
            <div class="full barra">
              <span class="espacio"></span>
              <button type="submit" class="lg-cta" [disabled]="ocupado() || ultimo === n.ultimo">
                <i [class]="ocupado() ? 'pi pi-spin pi-spinner' : 'pi pi-check'"></i> Guardar
              </button>
            </div>
          </form>
          <p class="nota">Ejemplo: si el último informe en Word fue el 0015-{{ n.anio }}, escribe 15 y el sistema seguirá con el 0016. El número solo puede subir, para que nunca se repita. En enero vuelve a empezar en 0001.</p>
        } @else {
          <p class="nota">La numeración la ajusta el dueño o un administrador.</p>
        }
      } @else if (error(); as er) {
        <p class="error"><i class="pi pi-exclamation-circle"></i> {{ er }}</p>
      }
    </section>
  `,
  styles: `
    dl { display: grid; grid-template-columns: 9rem 1fr; gap: 0.3rem 1rem; margin: 0 0 1rem; font-size: 0.86rem; }
    dt { color: var(--lg-muted); }
    dd { margin: 0; }
    .barra { display: flex; gap: 0.6rem; align-items: center; }
    .espacio { flex: 1; }
    .error { color: var(--lg-danger); margin: 0; font-size: 0.86rem; }
    .nota { font-size: 0.78rem; color: var(--lg-muted); margin: 0.6rem 0 0; }
  `,
})
export class NumeracionInformes implements OnInit {
  readonly puedeEditar = input(false);
  private readonly api = inject(ApiService);
  private readonly avisos = inject(MessageService);

  protected readonly datos = signal<EstadoNumeracion | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly error = signal<string | null>(null);
  protected ultimo = 0;

  ngOnInit() {
    void this.api.get<EstadoNumeracion>('/operaciones/informes/numeracion').then(
      (n) => this.mostrar(n),
      (e) => this.error.set(mensajeError(e) ?? 'No se pudo cargar la numeración'),
    );
  }

  protected async guardar() {
    const n = this.datos();
    if (!n) return;
    if (!Number.isInteger(this.ultimo) || this.ultimo < n.ultimo || this.ultimo > 99999) {
      this.error.set(`Escribe un número entero desde ${n.ultimo} (ya hay informes hasta ese número) hasta 99999.`);
      return;
    }
    this.ocupado.set(true);
    this.error.set(null);
    try {
      const r = await this.api.put<EstadoNumeracion>('/operaciones/informes/numeracion', { ultimo: this.ultimo });
      this.mostrar(r);
      this.avisos.add({ severity: 'success', summary: 'Numeración guardada', detail: `El siguiente informe será el N.° ${r.siguiente}.`, life: 4000 });
    } catch (e) {
      this.error.set(mensajeError(e) ?? 'No se pudo guardar');
    } finally {
      this.ocupado.set(false);
    }
  }

  private mostrar(n: EstadoNumeracion) {
    this.datos.set(n);
    this.ultimo = n.ultimo;
  }
}
