import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { TableModule } from 'primeng/table';
import { dinero, hoy } from '../../../finanzas/utils/calculos';
import { OperacionesApi, type RegistroVendedor } from '../../../servicios/services/operaciones-api.service';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/** Registro por vendedor: cuántas cotizaciones hizo, aprobadas, al aire y rechazadas, con filtro de periodo. */
@Component({
  selector: 'app-registro-cotizaciones',
  imports: [FormsModule, TableModule, SelectModule, SelectButtonModule, MessageModule],
  templateUrl: './registro.html',
  styleUrl: './registro.scss',
})
export class RegistroCotizaciones implements OnInit {
  private readonly api = inject(OperacionesApi);
  private readonly avisos = inject(MessageService);

  protected readonly dinero = dinero;
  protected readonly cargando = signal(true);
  protected readonly filas = signal<RegistroVendedor[]>([]);

  private readonly anioActual = Number(hoy().slice(0, 4));
  protected readonly anio = signal(this.anioActual);
  /** 0 = todo el año; 1..12 = mes. */
  protected readonly mes = signal(0);
  protected readonly historico = signal(false);

  protected readonly anios = Array.from({ length: 5 }, (_, i) => {
    const a = this.anioActual - i;
    return { label: String(a), value: a };
  });
  protected readonly meses = [
    { label: 'Todo el año', value: 0 },
    ...MESES.map((m, i) => ({ label: m, value: i + 1 })),
  ];
  protected readonly alcance = [
    { label: 'Por periodo', value: false },
    { label: 'Histórico', value: true },
  ];

  /** Totales de la tabla (fila de pie). */
  protected readonly totales = computed(() => {
    const l = this.filas();
    const s = (f: (r: RegistroVendedor) => number) => l.reduce((a, r) => a + f(r), 0);
    const aprobadas = s((r) => r.aprobadas);
    const rechazadas = s((r) => r.rechazadas);
    return {
      total: s((r) => r.total),
      borradores: s((r) => r.borradores),
      enviadas: s((r) => r.enviadas),
      aprobadas,
      rechazadas,
      tasa: tasaPct(aprobadas, rechazadas),
      pen: s((r) => r.aprobadoPen),
      usd: s((r) => r.aprobadoUsd),
    };
  });

  protected readonly etiquetaPeriodo = computed(() => {
    if (this.historico()) return 'Todo el histórico';
    if (this.mes() === 0) return `Año ${this.anio()}`;
    return `${MESES[this.mes() - 1]} ${this.anio()}`;
  });

  ngOnInit() {
    void this.cargar();
  }

  protected tasa(r: RegistroVendedor): number | null {
    return tasaPct(r.aprobadas, r.rechazadas);
  }

  protected cambiar() {
    void this.cargar();
  }

  private rango(): { desde?: string; hasta?: string } {
    if (this.historico()) return {};
    const a = this.anio();
    if (this.mes() === 0) return { desde: `${a}-01-01`, hasta: `${a}-12-31` };
    const m = this.mes();
    const ultimo = new Date(a, m, 0).getDate();
    const mm = String(m).padStart(2, '0');
    return { desde: `${a}-${mm}-01`, hasta: `${a}-${mm}-${String(ultimo).padStart(2, '0')}` };
  }

  private async cargar() {
    this.cargando.set(true);
    try {
      const { desde, hasta } = this.rango();
      this.filas.set(await this.api.registroCotizaciones(desde, hasta));
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo cargar el registro', detail: mensaje(e), life: 6000 });
      this.filas.set([]);
    } finally {
      this.cargando.set(false);
    }
  }
}

/** Tasa de cierre: aprobadas / (aprobadas + rechazadas). Null si no hay respuestas. */
function tasaPct(aprobadas: number, rechazadas: number): number | null {
  const base = aprobadas + rechazadas;
  return base ? Math.round((aprobadas / base) * 100) : null;
}

function mensaje(e: unknown): string {
  const msg = (e as HttpErrorResponse)?.error?.message as string | string[] | undefined;
  return Array.isArray(msg) ? msg.join(' · ') : (msg ?? 'Inténtalo de nuevo.');
}
