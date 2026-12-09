import { Component, computed, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { dinero, hoy } from '../../../finanzas/utils/calculos';
import type { Cotizacion } from '../../../servicios/models/cotizacion.model';
import { NOMBRE_SERIE } from '../../../servicios/models/cotizacion.model';
import { CotizacionesStore } from '../../../servicios/services/cotizaciones-store.service';
import { ServiciosStore } from '../../../servicios/services/servicios-store.service';
import { totalesCotizacion, venceEl } from '../../../servicios/utils/cotizacion';

/** Días que faltan (negativo = ya venció). */
function diasHasta(fecha: string): number {
  return Math.round(
    (new Date(fecha + 'T00:00:00').getTime() - new Date(hoy() + 'T00:00:00').getTime()) /
      86_400_000,
  );
}

/** Panel del vendedor: sus cotizaciones abiertas, lo que cerró este mes y a quién dar seguimiento. */
@Component({
  selector: 'app-panel-ventas',
  imports: [RouterLink],
  templateUrl: './panel.html',
  styleUrl: './panel.scss',
})
export class PanelVentas implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly store = inject(CotizacionesStore);
  protected readonly servicios = inject(ServiciosStore);

  protected readonly series = NOMBRE_SERIE;
  protected readonly dinero = dinero;
  protected readonly cargando = this.store.cargando;

  private readonly mias = computed(() => {
    const yo = this.auth.usuario()?.id;
    return this.store.cotizaciones().filter((c) => c.creadoPor === yo);
  });

  protected readonly kpis = computed(() => {
    const l = this.mias();
    const mes = hoy().slice(0, 7);
    const aprobadasMes = l.filter((c) => c.estado === 'aprobada' && c.fecha.startsWith(mes));
    const aprobadas = l.filter((c) => c.estado === 'aprobada').length;
    const rechazadas = l.filter((c) => c.estado === 'rechazada').length;
    const suma = (moneda: 'PEN' | 'USD') =>
      aprobadasMes
        .filter((c) => c.moneda === moneda)
        .reduce((s, c) => s + totalesCotizacion(c).valorVenta, 0);
    return {
      borradores: l.filter((c) => c.estado === 'borrador').length,
      enviadas: l.filter((c) => c.estado === 'enviada').length,
      vencidas: l.filter((c) => c.estado === 'enviada' && venceEl(c) < hoy()).length,
      aprobadasMes: aprobadasMes.length,
      soles: suma('PEN'),
      dolares: suma('USD'),
      tasa:
        aprobadas + rechazadas ? Math.round((aprobadas / (aprobadas + rechazadas)) * 100) : null,
    };
  });

  /** Enviadas sin respuesta: primero las que vencen antes. */
  protected readonly seguimiento = computed(() =>
    this.mias()
      .filter((c) => c.estado === 'enviada')
      .map((c) => ({ c, dias: diasHasta(venceEl(c)) }))
      .sort((a, b) => a.dias - b.dias)
      .slice(0, 8),
  );

  protected readonly cerradas = computed(() =>
    this.mias()
      .filter((c) => c.estado === 'aprobada')
      .slice(0, 6),
  );

  ngOnInit() {
    void this.store.recargar();
  }

  protected valor(c: Cotizacion) {
    return dinero(totalesCotizacion(c).valorVenta, c.moneda);
  }

  protected plazo(dias: number): string {
    if (dias < 0) return `Venció hace ${-dias} día${dias === -1 ? '' : 's'}`;
    if (dias === 0) return 'Vence hoy';
    return `Vence en ${dias} día${dias === 1 ? '' : 's'}`;
  }

  protected fechaPe(f: string) {
    return f.split('-').reverse().join('/');
  }
}
