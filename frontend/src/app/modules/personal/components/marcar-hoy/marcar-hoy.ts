import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { aMinutos } from '../../utils/horas';
import { Marcar } from '../../views/marcar/marcar';

/**
 * Entrada y salida de hoy, siempre a la vista (vista de Logística). Usa las mismas reglas que
 * "Marcar asistencia": la ubicación o el código de la oficina los valida el servidor, y la hora
 * la pone él. En el dashboard va compacto; si ahí falta un dato, lleva a la pantalla completa.
 */
@Component({
  selector: 'app-marcar-hoy',
  imports: [FormsModule],
  templateUrl: './marcar-hoy.html',
  styleUrl: './marcar-hoy.scss',
})
export class MarcarHoy extends Marcar {
  private readonly router = inject(Router);

  readonly compacto = input(false);
  /** Hora de la pantalla, solo para mostrarla. */
  readonly ahora = input.required<Date>();

  /** La salida pide confirmar: después no se puede cambiar. */
  protected readonly confirmando = signal(false);
  protected readonly ocupado = computed(() => this.enviando() || this.buscando());

  protected readonly hora = computed(() => {
    const a = this.ahora();
    return `${String(a.getHours()).padStart(2, '0')}:${String(a.getMinutes()).padStart(2, '0')}`;
  });
  protected readonly lleva = computed(() => {
    const e = this.marcaHoy()?.entrada;
    return e ? duracion(aMinutos(this.hora()) - aMinutos(e)) : '';
  });

  protected readonly filas = computed(() => {
    const m = this.marcaHoy();
    const a = this.accion();
    return [
      { nombre: 'Entrada', hora: m?.entrada, activa: a === 'entrada', nota: '' },
      {
        nombre: 'Salida',
        hora: m?.salida,
        activa: a === 'salida',
        nota: a === 'entrada' ? 'Se activa al marcar tu entrada' : '',
      },
    ];
  });

  constructor() {
    super();
    // Si la empresa no usa GPS, se abre directo en el código de la oficina
    effect(() => {
      const m = this.sim.horario().metodos;
      if (this.metodo() === 'gps' && !m.gps && m.codigo) this.metodo.set('codigo');
    });
  }

  protected pulsar() {
    if (this.accion() === 'salida') this.confirmando.set(true);
    else this.registrar();
  }

  protected registrar() {
    this.confirmando.set(false);
    if (this.metodo() === 'codigo') {
      if (this.compacto()) return void this.router.navigate(['/personal/marcar']);
      return this.marcarCodigo();
    }
    this.ubicarYMarcar();
  }

  /** Un solo toque: pide la ubicación y marca con ella. No se guarda ni se rastrea nada más. */
  private ubicarYMarcar() {
    if (!('geolocation' in navigator)) return this.sinUbicacion();
    this.buscando.set(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        this.buscando.set(false);
        this.ubicacion.set({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          precision: Math.round(p.coords.accuracy),
        });
        this.marcarGps();
      },
      () => {
        this.buscando.set(false);
        this.sinUbicacion();
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  private sinUbicacion() {
    this.error('No se pudo leer tu ubicación. Activa el GPS, usa el código de la oficina o avisa que tu celular falla.');
    if (this.compacto()) void this.router.navigate(['/personal/marcar']);
  }
}

/** "8 h 5 min", "45 min". */
export function duracion(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  const h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min` : `${m} min`;
}
