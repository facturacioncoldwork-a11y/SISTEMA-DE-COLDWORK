import { Component, computed, model } from '@angular/core';

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Primer año con datos en el sistema. */
const PRIMER_ANIO = 2026;

/** Primer y último día del periodo (mes 0 = todo el año), en AAAA-MM-DD. */
export function rangoPeriodo(anio: number, mes: number): { desde: string; hasta: string } {
  if (!mes) return { desde: `${anio}-01-01`, hasta: `${anio}-12-31` };
  const mm = String(mes).padStart(2, '0');
  return { desde: `${anio}-${mm}-01`, hasta: `${anio}-${mm}-${new Date(anio, mes, 0).getDate()}` };
}

/** "Diciembre 2026" o "Año 2026". */
export function nombrePeriodo(anio: number, mes: number): string {
  return mes ? `${MESES[mes - 1]} ${anio}` : `Año ${anio}`;
}

/** Elegir el año completo o un mes. No deja pasar al futuro. */
@Component({
  selector: 'app-periodo',
  template: `
    <div class="periodo">
      <span class="anio">
        <button type="button" (click)="cambiarAnio(-1)" [disabled]="anio() <= primero" aria-label="Año anterior"><i class="pi pi-chevron-left"></i></button>
        <b>{{ anio() }}</b>
        <button type="button" (click)="cambiarAnio(1)" [disabled]="anio() >= anioHoy" aria-label="Año siguiente"><i class="pi pi-chevron-right"></i></button>
      </span>
      <select (change)="mes.set(+$any($event.target).value)" aria-label="Mes o año completo">
        <option [value]="0" [selected]="mes() === 0">Todo el año</option>
        @for (m of meses(); track m.n) {
          <option [value]="m.n" [selected]="mes() === m.n">{{ m.nombre }}</option>
        }
      </select>
    </div>
  `,
  styles: `
    .periodo { display: inline-flex; gap: 0.5rem; align-items: center; }
    .anio { display: inline-flex; align-items: center; background: #fff; border: 1px solid var(--lg-line); border-radius: 0.85rem; padding: 0.15rem; }
    .anio b { min-width: 3.2rem; text-align: center; font-size: 0.9rem; }
    .anio button { border: 0; background: transparent; width: 2.1rem; height: 2.1rem; border-radius: 0.65rem; cursor: pointer; color: var(--lg-muted); }
    .anio button:hover:not(:disabled) { background: var(--lg-soft); color: var(--lg-ink); }
    .anio button:disabled { opacity: 0.3; cursor: default; }
    select { font: inherit; font-size: 0.88rem; font-weight: 600; color: var(--lg-ink); background: #fff; border: 1px solid var(--lg-line); border-radius: 0.85rem; padding: 0.55rem 0.8rem; cursor: pointer; }
  `,
})
export class Periodo {
  readonly anio = model.required<number>();
  /** 0 = todo el año; 1 a 12 = mes. */
  readonly mes = model.required<number>();
  protected readonly primero = PRIMER_ANIO;
  protected readonly anioHoy = new Date().getFullYear();
  protected readonly meses = computed(() => this.mesesDe(this.anio()));

  private mesesDe(anio: number) {
    const ultimo = anio < this.anioHoy ? 12 : new Date().getMonth() + 1;
    return MESES.slice(0, ultimo).map((nombre, i) => ({ n: i + 1, nombre }));
  }

  protected cambiarAnio(paso: number) {
    const anio = this.anio() + paso;
    if (this.mes() > this.mesesDe(anio).length) this.mes.set(0);
    this.anio.set(anio);
  }
}
