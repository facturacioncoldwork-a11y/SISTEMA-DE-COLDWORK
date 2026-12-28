import { Component, computed, input } from '@angular/core';
import { deISO } from '../../models/plazos';
import type { MesMovimientos } from '../../models/tablero';
import { DineroPipe } from '../../pipes/dinero.pipe';

/** Líneas de entradas y salidas por mes, con el detalle al pasar el mouse o con el teclado. */
@Component({
  selector: 'app-grafico-meses',
  imports: [DineroPipe],
  templateUrl: './grafico-meses.html',
  styleUrl: './grafico-meses.scss',
})
export class GraficoMeses {
  readonly datos = input.required<MesMovimientos[]>();

  protected readonly maximo = computed(() =>
    escala(Math.max(...this.datos().flatMap((d) => [d.entradas, d.salidas]), 0)),
  );
  protected readonly marcas = computed(() =>
    [1, 0.75, 0.5, 0.25, 0].map((f) => ({ y: 100 - f * 100, texto: abreviar(this.maximo() * f) })),
  );

  protected readonly meses = computed(() => {
    const l = this.datos();
    return l.map((d, i) => {
      const fecha = deISO(`${d.mes}-01`);
      const nombre = fecha.toLocaleDateString('es-PE', { month: 'long' });
      return {
        ...d,
        nombre: nombre.charAt(0).toUpperCase() + nombre.slice(1),
        corto: nombre.slice(0, 3),
        x: ((i + 0.5) / l.length) * 100,
        izquierda: (i / l.length) * 100,
        yEntradas: this.y(d.entradas),
        ySalidas: this.y(d.salidas),
      };
    });
  });

  protected readonly entradas = computed(() => curva(this.meses().map((m) => [m.x, m.yEntradas])));
  protected readonly salidas = computed(() => curva(this.meses().map((m) => [m.x, m.ySalidas])));
  protected readonly area = computed(() => {
    const m = this.meses();
    return m.length ? `${this.entradas()}L${m[m.length - 1].x},100L${m[0].x},100Z` : '';
  });
  protected readonly etiquetas = computed(() => {
    const m = this.meses();
    const mayor = (clave: 'entradas' | 'salidas') =>
      m.reduce((a, b) => (b[clave] > a[clave] ? b : a), m[0]);
    if (!m.length) return [];
    const e = mayor('entradas');
    const s = mayor('salidas');
    return [
      { texto: 'Mayor entrada', clase: 'entrada', x: e.x, y: e.yEntradas, hay: e.entradas > 0 },
      { texto: 'Mayor salida', clase: 'salida', x: s.x, y: s.ySalidas, hay: s.salidas > 0 },
    ].filter((x) => x.hay);
  });

  private y(n: number) {
    return 100 - (n / this.maximo()) * 100;
  }
}

/** Tope del eje: un número redondo que se divide bien en cuatro. */
function escala(max: number): number {
  if (max <= 0) return 100;
  const base = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map((f) => f * base).find((t) => t >= max * 1.05) ?? 20 * base;
}

function abreviar(n: number): string {
  if (n < 1000) return `${Math.round(n)}`;
  const mil = n / 1000;
  return `${Number.isInteger(mil) ? mil : mil.toFixed(1)} mil`;
}

/** Curva suave que nunca pasa por encima ni por debajo de los datos (monótona). */
function curva(p: number[][]): string {
  if (!p.length) return '';
  if (p.length === 1) return `M${p[0]}`;
  const dx = p[1][0] - p[0][0];
  const s = p.slice(1).map((q, i) => (q[1] - p[i][1]) / dx);
  const t = p.map((_, i) => {
    if (i === 0) return s[0];
    if (i === p.length - 1) return s[i - 1];
    return s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]);
  });
  return (
    `M${p[0]}` +
    p
      .slice(1)
      .map((q, i) => `C${p[i][0] + dx / 3},${p[i][1] + (t[i] * dx) / 3} ${q[0] - dx / 3},${q[1] - (t[i + 1] * dx) / 3} ${q}`)
      .join('')
  );
}
