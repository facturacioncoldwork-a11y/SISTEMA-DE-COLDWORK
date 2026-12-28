import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { mensajeError } from '../../../../core/api/errores';
import { IaApi, type EstadoIa } from '../../../servicios/services/ia-api.service';

type Proveedor = 'gemini' | 'openai' | 'claude';

interface InfoProveedor {
  valor: Proveedor;
  nombre: string;
  modelo: string;
  clave: string;
  /** Dónde sacar la clave (ayuda breve). */
  ayuda: string;
}

const PROVEEDORES: InfoProveedor[] = [
  { valor: 'gemini', nombre: 'Google Gemini', modelo: 'gemini-flash-latest', clave: 'AIza…', ayuda: 'Crea una clave gratuita en Google AI Studio (aistudio.google.com → Get API key).' },
  { valor: 'openai', nombre: 'OpenAI o compatible', modelo: 'gpt-4o-mini', clave: 'sk-…', ayuda: 'Clave de platform.openai.com, o de cualquier servicio compatible con OpenAI (DeepSeek, Groq, OpenRouter, un servidor propio…) indicando su URL.' },
  { valor: 'claude', nombre: 'Claude (Anthropic)', modelo: 'claude-3-5-haiku-latest', clave: 'sk-ant-…', ayuda: 'Crea una clave en console.anthropic.com → API Keys.' },
];

/**
 * Conexión de la empresa con una IA para escanear placas, leer el avance/Testo, redactar y usar el
 * asistente del informe. No depende de un proveedor: la empresa elige Gemini, cualquier servicio
 * compatible con OpenAI o Claude, pega su clave de API y (si aplica) la URL base. La clave viaja una
 * sola vez al servidor y se guarda cifrada: nunca se vuelve a mostrar.
 */
@Component({
  selector: 'app-conexion-ia',
  imports: [FormsModule, DatePipe],
  template: `
    <section class="lg-card">
      <div class="lg-card__head">
        <div><h3>Conexión con IA</h3><p>Escanea placas, lee el avance y el reporte Testo, redacta y ordena el informe</p></div>
        @if (estado()?.configurado) {
          <span class="lg-chip ok">Conectada</span>
        }
      </div>

      @if (estado(); as e) {
        @if (e.configurado) {
          <dl>
            <dt>Proveedor</dt><dd>{{ nombreProveedor(e.proveedor) }}</dd>
            <dt>Modelo</dt><dd>{{ e.modelo || modeloPorDefecto(e.proveedor) }}</dd>
            @if (e.url) { <dt>URL</dt><dd>{{ e.url }}</dd> }
            @if (e.actualizadoEn) { <dt>Actualizada</dt><dd>{{ e.actualizadoEn | date: 'dd/MM/yyyy HH:mm' }}</dd> }
          </dl>
        } @else {
          <p class="intro">Elige el proveedor de IA que prefieras y pega su clave de API. Puedes cambiarlo cuando quieras.</p>
        }

        @if (puedeEditar() && !abierto()) {
          <div class="barra">
            <span class="espacio"></span>
            <button type="button" class="lg-cta" [class.lg-cta--suave]="e.configurado" (click)="abrir()">
              <i [class]="e.configurado ? 'pi pi-pencil' : 'pi pi-link'"></i> {{ e.configurado ? 'Cambiar conexión' : 'Conectar IA' }}
            </button>
          </div>
        }

        @if (puedeEditar() && abierto()) {
          <form class="lg-form" (ngSubmit)="guardar()" autocomplete="off">
            <div class="full">
              <label for="ia-prov">Proveedor</label>
              <select id="ia-prov" name="prov" [(ngModel)]="proveedor">
                @for (p of proveedores; track p.valor) {
                  <option [value]="p.valor">{{ p.nombre }}</option>
                }
              </select>
              <p class="ayuda">{{ info().ayuda }}</p>
            </div>

            <div class="full">
              <label for="ia-key">Clave de API</label>
              <input id="ia-key" name="key" type="password" autocomplete="new-password" maxlength="300"
                     [placeholder]="e.configurado ? 'Guardada (escribe para cambiarla)' : info().clave" [(ngModel)]="apiKey" />
            </div>

            @if (proveedor() === 'openai') {
              <div class="full">
                <label for="ia-url">URL base <span class="opc">(opcional)</span></label>
                <input id="ia-url" name="url" maxlength="200" placeholder="https://api.openai.com/v1" [(ngModel)]="url" />
                <p class="ayuda">Déjala vacía para OpenAI. Para otro servicio compatible, pega aquí su URL base (debe empezar por https://).</p>
              </div>
            }

            <div class="full">
              <label for="ia-mod">Modelo <span class="opc">(opcional)</span></label>
              <input id="ia-mod" name="mod" maxlength="80" [placeholder]="info().modelo" [(ngModel)]="modelo" />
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
          <p class="nota">La clave se guarda cifrada y no se vuelve a mostrar. Al usar la IA, el texto o la foto se envían al proveedor que elijas solo para procesarlos; no los guardamos.</p>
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
    .intro { margin: 0 0 1rem; font-size: 0.86rem; color: var(--lg-muted); }
    .lg-form { display: grid; gap: 0.7rem; }
    label { display: block; font-size: 0.8rem; color: var(--lg-muted); margin-bottom: 0.25rem; }
    .opc { color: var(--lg-muted); font-weight: 400; }
    input, select { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .ayuda { font-size: 0.78rem; color: var(--lg-muted); margin: 0.3rem 0 0; }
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

  protected readonly proveedores = PROVEEDORES;
  protected readonly estado = signal<EstadoIa | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly abierto = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly proveedor = signal<Proveedor>('gemini');
  protected apiKey = '';
  protected modelo = '';
  protected url = '';

  /** Info del proveedor elegido (placeholder de clave, modelo y ayuda). */
  protected readonly info = computed(() => PROVEEDORES.find((p) => p.valor === this.proveedor()) ?? PROVEEDORES[0]);

  async ngOnInit() {
    try {
      const e = await this.api.conexion();
      this.estado.set(e);
      this.cargarDesde(e);
    } catch {
      this.estado.set({ configurado: false });
    }
  }

  protected nombreProveedor(p?: string): string {
    return PROVEEDORES.find((x) => x.valor === p)?.nombre ?? (p || 'Google Gemini');
  }
  protected modeloPorDefecto(p?: string): string {
    return PROVEEDORES.find((x) => x.valor === p)?.modelo ?? 'gemini-flash-latest';
  }

  private cargarDesde(e: EstadoIa) {
    this.proveedor.set((PROVEEDORES.some((p) => p.valor === e.proveedor) ? e.proveedor : 'gemini') as Proveedor);
    this.modelo = e.modelo ?? '';
    this.url = e.url ?? '';
  }

  protected abrir() {
    const e = this.estado();
    if (e) this.cargarDesde(e);
    this.error.set(null);
    this.abierto.set(true);
  }

  protected cerrar() {
    const e = this.estado();
    this.apiKey = '';
    if (e) this.cargarDesde(e);
    this.error.set(null);
    this.confirmarQuitar.set(false);
    this.abierto.set(false);
  }

  protected async guardar() {
    const key = this.apiKey.trim();
    if (key.length < 10) {
      this.error.set('Pega la clave de API del proveedor que elegiste.');
      return;
    }
    const url = this.url.trim();
    if (this.proveedor() === 'openai' && url && !/^https:\/\/\S+$/.test(url)) {
      this.error.set('La URL base debe empezar por https://');
      return;
    }
    this.error.set(null);
    this.ocupado.set(true);
    try {
      const e = await this.api.guardarConexion({
        apiKey: key,
        proveedor: this.proveedor(),
        modelo: this.modelo.trim() || undefined,
        url: this.proveedor() === 'openai' && url ? url : undefined,
      });
      this.estado.set(e);
      this.cargarDesde(e);
      this.apiKey = '';
      this.abierto.set(false);
      this.avisos.add({ severity: 'success', summary: 'IA conectada', detail: 'Ya puedes usar la IA del informe con este proveedor.', life: 5000 });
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
      this.modelo = '';
      this.url = '';
      this.proveedor.set('gemini');
      this.abierto.set(false);
      this.avisos.add({ severity: 'success', summary: 'IA desconectada', life: 3000 });
    } catch (err) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo desconectar', detail: mensajeError(err), life: 5000 });
    } finally {
      this.ocupado.set(false);
    }
  }
}
