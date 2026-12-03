import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { addIcons } from 'ionicons';
import { sendOutline } from 'ionicons/icons';
import { mensajeError } from '../../../../core/api/errores';
import { AvisosService } from '../../../../core/avisos/avisos.service';
import type { Mensaje } from '../../models/ordenes.model';
import { OrdenesApi } from '../../services/ordenes-api.service';
import { OrdenesStore } from '../../services/ordenes-store.service';

/** Mensajes del equipo dentro de la orden (los mismos que se ven en la web). */
@Component({
  selector: 'app-chat-orden',
  imports: [IonInput, IonButton, IonIcon, IonSpinner],
  template: `
    <section class="cw-bloque">
      @if (cargando()) {
        <ion-spinner name="dots" />
      }
      @for (m of mensajes(); track $index) {
        <div class="burbuja" [class.mia]="m.autorId === store.yo()">
          <span class="autor">{{ m.autor }} · {{ m.hora }}</span>
          <span>{{ m.texto }}</span>
        </div>
      } @empty {
        @if (!cargando()) {
          <p class="cw-suave">Sin mensajes. Escribe al equipo o a la oficina.</p>
        }
      }
    </section>
    <div class="cw-fila escribir">
      <ion-input fill="outline" placeholder="Escribe un mensaje" aria-label="Mensaje" [maxlength]="500" [value]="texto()"
        (ionInput)="texto.set($event.detail.value ?? '')" (keyup.enter)="enviar()" />
      <ion-button (click)="enviar()" [disabled]="!texto().trim() || enviando()" aria-label="Enviar">
        <ion-icon slot="icon-only" name="send-outline" />
      </ion-button>
    </div>
  `,
  styles: `
    .burbuja { display: flex; flex-direction: column; max-width: 85%; margin: 6px 0; padding: 8px 10px; border-radius: 12px; background: #f1f5f9; font-size: 0.92rem; }
    .burbuja.mia { margin-left: auto; background: #e0f2fe; }
    .autor { font-size: 0.72rem; color: #64748b; margin-bottom: 2px; }
    .escribir { padding: 0 12px 16px; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatOrden {
  private readonly api = inject(OrdenesApi);
  private readonly avisos = inject(AvisosService);
  protected readonly store = inject(OrdenesStore);

  readonly ordenId = input.required<string>();
  protected readonly mensajes = signal<Mensaje[]>([]);
  protected readonly cargando = signal(false);
  protected readonly enviando = signal(false);
  protected readonly texto = signal('');

  constructor() {
    addIcons({ sendOutline });
    effect(() => {
      const id = this.ordenId();
      untracked(() => void this.cargar(id));
    });
  }

  private async cargar(id: string) {
    this.cargando.set(true);
    try {
      this.mensajes.set(await this.api.mensajes(id));
    } catch (e) {
      this.avisos.error(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  protected async enviar() {
    const t = this.texto().trim().slice(0, 500);
    if (!t || this.enviando()) return;
    this.enviando.set(true);
    try {
      const m = await this.api.enviarMensaje(this.ordenId(), t);
      this.mensajes.update((l) => [...l, m]);
      this.texto.set('');
    } catch (e) {
      this.avisos.error(mensajeError(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
