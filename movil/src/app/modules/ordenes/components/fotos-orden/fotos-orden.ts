import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { addIcons } from 'ionicons';
import { cameraOutline, closeCircle, imagesOutline } from 'ionicons/icons';
import { AvisosService } from '../../../../core/avisos/avisos.service';
import { RedService } from '../../../../core/red/red.service';
import type { Foto, OrdenTrabajo } from '../../models/ordenes.model';
import { FotosService } from '../../services/fotos.service';
import { OrdenesStore } from '../../services/ordenes-store.service';

const ETAPAS: { clave: Foto['etapa']; nombre: string }[] = [
  { clave: 'antes', nombre: 'Antes' },
  { clave: 'durante', nombre: 'Durante' },
  { clave: 'despues', nombre: 'Después' },
];

/** Fotos del servicio por etapa (cámara o galería). Se comprimen y suben al almacenamiento privado. */
@Component({
  selector: 'app-fotos-orden',
  imports: [IonButton, IonIcon, IonSpinner],
  template: `
    @if (!red.enLinea()) {
      <div class="cw-aviso">Sin señal no se pueden subir fotos. Tómalas con la cámara del celular y súbelas desde la galería cuando vuelva la conexión.</div>
    }
    @for (e of etapas; track e.clave) {
      <section class="cw-bloque">
        <div class="cw-fila cabecera">
          <h2>{{ e.nombre }}</h2>
          @if (editable()) {
            <ion-button size="small" (click)="tomar(e.clave)" [disabled]="!red.enLinea()" aria-label="Tomar foto">
              <ion-icon slot="icon-only" name="camera-outline" />
            </ion-button>
            <ion-button size="small" fill="outline" (click)="elegir(e.clave)" [disabled]="!red.enLinea()" aria-label="Elegir de la galería">
              <ion-icon slot="icon-only" name="images-outline" />
            </ion-button>
          }
        </div>
        <div class="rejilla">
          @for (f of de(e.clave); track f.id) {
            <div class="celda">
              <figure>
                @if (fotos.url(f.url); as src) {
                  <img [src]="src" [alt]="f.nota || 'Foto ' + e.nombre" loading="lazy" />
                } @else {
                  <ion-spinner name="dots" />
                }
                @if (editable()) {
                  <button type="button" class="quitar" (click)="quitar(f.id)" aria-label="Quitar foto"><ion-icon name="close-circle" /></button>
                }
              </figure>
              @if (f.nota) {
                <button type="button" class="nota" (click)="comentar(f)" [disabled]="!editable()">{{ f.nota }}</button>
              } @else if (editable()) {
                <button type="button" class="nota vacia" (click)="comentar(f)">+ Comentario</button>
              }
            </div>
          } @empty {
            <p class="cw-suave">Sin fotos.</p>
          }
          @if (subiendo()[e.clave]) {
            <figure class="subiendo"><ion-spinner name="crescent" /></figure>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .cabecera h2 { margin: 0; flex: 1; }
    .rejilla { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 10px; }
    figure { position: relative; margin: 0; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: #e2e8f0;
      display: flex; align-items: center; justify-content: center; }
    img { width: 100%; height: 100%; object-fit: cover; }
    .quitar { position: absolute; top: 2px; right: 2px; background: none; border: 0; padding: 0; font-size: 1.6rem; color: #fff;
      filter: drop-shadow(0 1px 2px rgb(0 0 0 / 60%)); }
    .rejilla p { grid-column: 1 / -1; margin: 0; }
    .nota { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; width: 100%;
      margin-top: 4px; padding: 0; border: 0; background: none; text-align: left; font-size: 0.72rem; line-height: 1.25;
      color: var(--cw-suave); }
    .nota.vacia { color: var(--ion-color-primary); font-weight: 600; }
    .nota:disabled { opacity: 1; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FotosOrden {
  protected readonly fotos = inject(FotosService);
  protected readonly red = inject(RedService);
  private readonly store = inject(OrdenesStore);
  private readonly avisos = inject(AvisosService);
  private readonly alertas = inject(AlertController);

  readonly orden = input.required<OrdenTrabajo>();
  protected readonly editable = computed(() => this.orden().estado === 'en_curso' || this.orden().estado === 'por_firmar');
  protected readonly etapas = ETAPAS;
  protected readonly subiendo = signal<Partial<Record<Foto['etapa'], number>>>({});

  constructor() {
    addIcons({ cameraOutline, imagesOutline, closeCircle });
  }

  protected de(etapa: Foto['etapa']) {
    return this.orden().informe.fotos.filter((f) => f.etapa === etapa);
  }

  protected async tomar(etapa: Foto['etapa']) {
    try {
      const blob = await this.fotos.tomar();
      if (blob) await this.subir(etapa, [blob]);
    } catch (e) {
      this.avisos.error(e instanceof Error ? e.message : 'No se pudo tomar la foto.');
    }
  }

  protected async elegir(etapa: Foto['etapa']) {
    try {
      await this.subir(etapa, await this.fotos.elegir());
    } catch (e) {
      this.avisos.error(e instanceof Error ? e.message : 'No se pudo elegir la foto.');
    }
  }

  private async subir(etapa: Foto['etapa'], blobs: Blob[]) {
    const id = this.orden().id;
    for (const blob of blobs) {
      this.subiendo.update((s) => ({ ...s, [etapa]: (s[etapa] ?? 0) + 1 }));
      try {
        const url = await this.fotos.subir(id, blob);
        // Se lee la orden de nuevo: pudo cambiar mientras subía
        const actual = this.store.orden(id);
        if (actual) this.store.cambiarInforme(id, { fotos: [...actual.informe.fotos, { id: crypto.randomUUID(), etapa, url, nota: '' }] });
      } catch (e) {
        this.avisos.error(e instanceof Error ? e.message : 'No se pudo subir la foto.');
      } finally {
        this.subiendo.update((s) => ({ ...s, [etapa]: (s[etapa] ?? 1) - 1 }));
      }
    }
  }

  /** Comentario de la foto: sale debajo de ella en el informe ("Bocinas nuevas instaladas"). */
  protected async comentar(f: Foto) {
    if (!this.editable()) return;
    const a = await this.alertas.create({
      header: 'Comentario de la foto',
      subHeader: 'Qué se ve o qué se hizo. Sale debajo de la foto en el informe.',
      inputs: [{ name: 'nota', type: 'textarea', value: f.nota ?? '', placeholder: 'Ej.: Bocinas nuevas instaladas', attributes: { maxlength: 120 } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Guardar',
          role: 'confirm',
          handler: (v: { nota?: string }) => {
            const nota = (v.nota ?? '').trim().slice(0, 120);
            const id = this.orden().id;
            const actual = this.store.orden(id);
            if (actual) this.store.cambiarInforme(id, { fotos: actual.informe.fotos.map((x) => (x.id === f.id ? { ...x, nota } : x)) });
          },
        },
      ],
    });
    await a.present();
  }

  protected async quitar(fotoId: string) {
    const a = await this.alertas.create({
      header: '¿Quitar la foto del informe?',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Quitar', role: 'destructive', handler: () => this.store.cambiarInforme(this.orden().id, { fotos: this.orden().informe.fotos.filter((f) => f.id !== fotoId) }) },
      ],
    });
    await a.present();
  }
}
