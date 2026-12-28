import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { deISO, hoyISO } from '../../../logistica/models/plazos';
import { duracion, MarcarHoy } from '../../components/marcar-hoy/marcar-hoy';
import type { Justificacion } from '../../models/personal.model';
import { AsistenciaStore } from '../../services/asistencia-store.service';
import { resumenDia } from '../../utils/horas';

const AUSENCIAS: Record<Justificacion, string> = {
  descanso_medico: 'Descanso médico',
  vacaciones: 'Vacaciones',
  permiso: 'Permiso',
  licencia: 'Licencia',
};

/** Asistencia por días (vista de Logística): hoy, el resumen del mes y los últimos días. */
@Component({
  selector: 'app-asistencia-dias',
  imports: [MarcarHoy],
  templateUrl: './asistencia-dias.html',
  styleUrl: './asistencia-dias.scss',
})
export class AsistenciaDias {
  protected readonly sim = inject(AsistenciaStore);
  protected readonly ahora = signal(new Date());

  protected readonly fecha = computed(() => {
    const f = this.ahora().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
    return f.charAt(0).toUpperCase() + f.slice(1);
  });
  protected readonly hora = computed(() =>
    this.ahora().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }),
  );
  protected readonly hoy = computed(() => this.sim.marcaDe(this.sim.yoId()));
  protected readonly trabajadoHoy = computed(() => {
    const m = this.hoy();
    return m?.salida ? duracion(resumenDia(m, this.sim.horario()).trabajados) : null;
  });

  private readonly marcas = computed(() =>
    this.sim
      .marcas()
      .filter((m) => m.trabajadorId === this.sim.yoId())
      .map((m) => ({ ...m, resumen: resumenDia(m, this.sim.horario()) })),
  );
  /** Total del mes; solo se carga el mes en curso. */
  protected readonly mes = computed(() => {
    const l = this.marcas();
    const tarde = l.filter((m) => m.resumen.tardanza > 0);
    return {
      dias: l.length,
      horas: Math.round(l.reduce((t, m) => t + m.resumen.trabajados, 0) / 60),
      tardanzas: tarde.length,
      minutosTarde: tarde.reduce((t, m) => t + m.resumen.tardanza, 0),
    };
  });

  protected readonly dias = computed(() => {
    const hoy = hoyISO();
    const yo = this.sim.yoId();
    const conMarca = this.marcas()
      .filter((m) => m.fecha < hoy)
      .map((m) => ({
        fecha: m.fecha,
        entrada: m.entrada ?? '',
        salida: m.salida ?? 'Sin marcar',
        total: m.salida ? duracion(m.resumen.trabajados) : '',
        nota: m.pendiente
          ? 'Por aprobar'
          : m.resumen.tardanza
            ? `Tarde ${m.resumen.tardanza} min`
            : m.salidaEnCampo
              ? 'Salida en campo'
              : '',
        alerta: m.pendiente || m.resumen.tardanza > 0 || !m.salida,
      }));
    const sinMarca = [
      ...this.sim.ausencias().map((a) => ({ ...a, nota: AUSENCIAS[a.tipo] })),
      ...this.sim.comisiones().map((c) => ({ ...c, nota: c.destino ? `Comisión en ${c.destino}` : 'Comisión' })),
    ]
      .filter((a) => a.trabajadorId === yo && a.fecha < hoy && !conMarca.some((m) => m.fecha === a.fecha))
      .map((a) => ({ fecha: a.fecha, entrada: '', salida: '', total: '', nota: a.nota, alerta: false }));
    return [...conMarca, ...sinMarca]
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .slice(0, 5)
      .map((d) => ({
        ...d,
        numero: deISO(d.fecha).getDate(),
        dia: deISO(d.fecha).toLocaleDateString('es-PE', { weekday: 'long' }),
      }));
  });

  constructor() {
    const id = setInterval(() => this.ahora.set(new Date()), 10_000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }
}
