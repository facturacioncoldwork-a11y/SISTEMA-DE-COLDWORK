import { Component, computed, DestroyRef, effect, ElementRef, HostListener, inject, output, signal, untracked } from '@angular/core';
import type { Aviso } from '../../../modules/logistica/models/avisos';
import { MessageService } from 'primeng/api';
import { LogisticaVivo } from '../../../modules/logistica/services/logistica-vivo.service';
import type { Destino } from '../buscador/buscador';

/** Cada cuánto se buscan avisos nuevos mientras la pestaña está a la vista. */
const CADA_MS = 3 * 60_000;

/** Campana: lo que falta resolver y las novedades, con leído y no leído. */
@Component({
  selector: 'app-campana-logistica',
  templateUrl: './campana.html',
  styleUrl: './campana.scss',
  host: { '[class.suena]': 'suena()' },
})
export class CampanaLogistica {
  protected readonly vivo = inject(LogisticaVivo);
  private readonly mensajes = inject(MessageService);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly ir = output<Destino>();
  protected readonly abierto = signal(false);
  protected readonly suena = signal(false);

  protected readonly cuenta = computed(() => this.vivo.sinLeer().length);
  protected readonly urgente = computed(() => this.vivo.sinLeer().some((a) => a.urgente));
  protected readonly secciones = computed(() => [
    { titulo: 'Por resolver', avisos: this.vivo.porResolver() },
    { titulo: 'Novedades', avisos: this.vivo.novedades() },
  ]);

  /** Avisos ya vistos en esta visita: solo suena cuando aparece uno que no estaba. */
  private vistos: Set<string> | null = null;

  constructor() {
    const id = setInterval(() => {
      if (!document.hidden) void this.vivo.recargar();
    }, CADA_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
    effect(() => {
      const ids = this.vivo.sinLeer().map((a) => a.id);
      if (!this.vivo.listo()) return;
      untracked(() => {
        const nuevo = this.vistos && ids.some((id) => !this.vistos!.has(id));
        this.vistos = new Set([...(this.vistos ?? []), ...ids]);
        if (nuevo) this.sonar();
      });
    });
  }

  protected alternar() {
    this.abierto.update((v) => !v);
  }

  protected cerrar() {
    this.abierto.set(false);
  }

  protected async marcar(id: string, leido: boolean) {
    if (!(await this.vivo.marcar(id, leido))) this.noGuardo();
  }

  protected async marcarTodos() {
    if (!(await this.vivo.marcarTodos())) this.noGuardo();
  }

  private noGuardo() {
    this.mensajes.add({ severity: 'warn', summary: 'No se guardó', detail: 'Revisa tu conexión e inténtalo otra vez.' });
  }

  protected abrir(a: Aviso) {
    void this.marcar(a.id, true);
    this.cerrar();
    this.ir.emit({ ruta: a.ruta, params: a.params });
  }

  private sonar() {
    this.suena.set(true);
    setTimeout(() => this.suena.set(false), 1000);
  }

  @HostListener('document:click', ['$event'])
  protected fuera(e: MouseEvent) {
    // composedPath: el botón pulsado puede haber salido ya de la pantalla al marcarse leído
    if (this.abierto() && !e.composedPath().includes(this.raiz.nativeElement)) this.cerrar();
  }

  @HostListener('document:keydown.escape')
  protected escape() {
    if (!this.abierto()) return;
    this.cerrar();
    this.raiz.nativeElement.querySelector<HTMLElement>('.disparador')?.focus();
  }
}
