import { DatePipe } from '@angular/common';
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { mensajeError } from '../../../../core/api/errores';
import { IaApi, type EstadoIa } from '../../../servicios/services/ia-api.service';

/**
 * Conexión de la empresa con una IA (Gemini) para escanear la placa de los equipos y ordenar
 * las notas del técnico. La clave de API se escribe aquí, viaja una sola vez al servidor y se
 * guarda cifrada: nunca se vuelve a mostrar. Plan gratuito con la clave de Google AI Studio.
 */
@Component({
  selector: 'app-conexion-ia',
  imports: [FormsModule, DatePipe],
  template: `
    <section class="lg-card">
      <div class="lg-card__head">
        <div><h3>Conexión con IA</h3><p>Escanea la placa de los equipos y ordena las notas del técnico</p></div>
        @if (estado()?.configurado) {
          <span class="lg-chip ok">Conectada</span>
        }
      </div>

      @if (estado(); as e) {
        @if (e.configurado) {
          <dl>
            <dt>Proveedor</dt><dd>{{ e.proveedor === 'gemini' ? 'Google Gemini' : e.proveedor }}</dd>
            <dt>Modelo</dt><dd>{{ e.modelo || 'gemini-2.0-flash' }}</dd>
            @if (e.actualizadoEn) { <dt>Actualizada</dt><dd>{{ e.actualizadoEn | date: 'dd/MM/yyyy HH:mm' }}</dd> }
          </dl>
        } @else {
          <ol class="pasos">
            <li>Entra a <b>Google AI Studio</b> (aistudio.google.com) con tu cuenta de Google.</li>
            <li>En <b>Get API key</b> crea una clave gratuita (botón "Create API key").</li>
            <li>Cópiala y pégala aquí abajo. El plan gratuito alcanza para un equipo chico.</li>
          </ol>
        }

        @if (puedeEditar() && !abierto()) {
          <div class="barra">
            <span class="espacio"></span>
            <button type="button" class="lg-cta" [class.lg-cta--suave]="e.configurado" (click)="abierto.set(true)">
              <i [class]="e.configurado ? 'pi pi-pencil' : 'pi pi-link'"></i> {{ e.configurado ? 'Cambiar clave' : 'Conectar IA' }}
            </button>
          </div>
        }

        @if (puedeEditar() && abierto()) {
          <form class="lg-form" (ngSubmit)="guardar()" autocomplete="off">
            <div class="full">
              <label for="ia-key">Clave de API (Google AI Studio)</label>
              <input id="ia-key" name="key" type="password" autocomplete="new-password" maxlength="200"
                     [placeholder]="e.configurado ? 'Guardada (escribe para cambiarla)' : 'AIza…'" [(ngModel)]="apiKey" />
            </div>
            <div class="full">
              <label for="ia-mod">Modelo (opcional)</label>
              <input id="ia-mod" name="mod" maxlength="80" placeholder="gemini-2.0-flash" [(ngModel)]="modelo" />
            </div>
            @if (error(); as er) { <p class="full error"><i class="pi pi-exclamation-circle"></i> {{ er }}</p> }
            <div class="full barra">
              @if (e.configurado) {
                <button type="button" class="lg-cta lg-cta--suave peligro" (click)="quitar()" [disabled]="ocupado()">{{ confirmarQuitar() ? 'Confirmar: borrar clave' : 'Desconectar' }}</button>
              }
              <span class="espacio"></span>
              <button type="button" class="lg-cta lg-cta--suave" (click)="cerrar()" [disabled]="ocupado()">Cancelar</button>
              <button type="submit" class="lg-cta" [disabled]="ocupado()"><i class="pi pi-lock"></i> Guardar</button>
            </div>
          </form>
          <p class="nota">La clave se guarda cifrada y no se vuelve a mostrar. Al escanear, la foto se envía a la IA de Google solo para leerla; no la guardamos.</p>
        } @else if (!puedeEditar()) {
          <p class="nota">La conexión la registra el dueño o un administrador.</p>
        }
      }
    </section>
  `,
  styles: `
    dl { display: grid; grid-template-columns: 9rem 1fr; gap: 0.3rem 1rem; margin: 0 0 1rem; font-size: 0.86rem; }
    dt { color: var(--lg-muted); }
    dd { margin: 0; word-break: break-word; }
    .pasos { margin: 0 0 1rem; padding-left: 1.2rem; font-size: 0.86rem; display: grid; gap: 0.3rem; }
    .lg-form { display: grid; gap: 0.7rem; }
    label { display: block; font-size: 0.8rem; color: var(--lg-muted); margin-bottom: 0.25rem; }
    input { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .barra { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; }
    .espacio { flex: 1; }
    .peligro { color: var(--lg-danger); }
    .error { color: var(--lg-danger); margin: 0; font-size: 0.86rem; }
    .nota { font-size: 0.78rem; color: var(--lg-muted); margin: 0.6rem 0 0; }
  `,
})
export class ConexionIa implements OnInit {
  private readonly api = inject(IaApi);
  private readonly avisos = inject(MessageService);

  /** Lo decide la pantalla de Configuración (dueño o administrador). */
  readonly puedeEditar = input(false);
  protected readonly confirmarQuitar = signal(false);

  protected readonly estado = signal<EstadoIa | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly abierto = signal(false);
  protected readonly error = signal<string | null>(null);
  protected apiKey = '';
  protected modelo = '';

  async ngOnInit() {
    try {
      const e = await this.api.conexion();
      this.estado.set(e);
      this.modelo = e.modelo ?? '';
    } catch {
      this.estado.set({ configurado: false });
    }
  }

  protected cerrar() {
    this.apiKey = '';
    this.modelo = this.estado()?.modelo ?? '';
    this.error.set(null);
    this.confirmarQuitar.set(false);
    this.abierto.set(false);
  }

  protected async guardar() {
    const key = this.apiKey.trim();
    if (key.length < 10) {
      this.error.set('Pega la clave de API que te dio Google AI Studio.');
      return;
    }
    this.error.set(null);
    this.ocupado.set(true);
    try {
      const e = await this.api.guardarConexion({ apiKey: key, modelo: this.modelo.trim() || undefined });
      this.estado.set(e);
      this.apiKey = '';
      this.abierto.set(false);
      this.avisos.add({ severity: 'success', summary: 'IA conectada', detail: 'Ya puedes escanear placas y ordenar notas con IA.', life: 5000 });
    } catch (err) {
      this.error.set(mensajeError(err) ?? 'No se pudo guardar.');
    } finally {
      this.ocupado.set(false);
    }
  }

  protected async quitar() {
    if (!this.confirmarQuitar()) {
      this.confirmarQuitar.set(true);
      setTimeout(() => this.confirmarQuitar.set(false), 5000);
      return;
    }
    this.confirmarQuitar.set(false);
    this.ocupado.set(true);
    try {
      await this.api.quitarConexion();
      this.estado.set({ configurado: false });
      this.apiKey = '';
      this.abierto.set(false);
      this.avisos.add({ severity: 'success', summary: 'IA desconectada', life: 3000 });
    } catch (err) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo desconectar', detail: mensajeError(err), life: 5000 });
    } finally {
      this.ocupado.set(false);
    }
  }
}
