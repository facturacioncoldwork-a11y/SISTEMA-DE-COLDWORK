import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { addIcons } from 'ionicons';
import { checkmarkDoneOutline, lockClosedOutline } from 'ionicons/icons';
import { AvisosService } from '../../../../core/avisos/avisos.service';
import { RedService } from '../../../../core/red/red.service';
import { Firma } from '../../../../shared/components/firma/firma';
import type { OrdenTrabajo } from '../../models/ordenes.model';
import { OrdenesStore } from '../../services/ordenes-store.service';
import { faltaPara } from '../../utils/ordenes';

/** Conformidad del cliente: firma con el dedo, nombre y DNI. Al cerrar, la orden ya no se puede cambiar. */
@Component({
  selector: 'app-cierre-orden',
  imports: [Firma, IonInput, IonButton, IonIcon, IonSpinner],
  template: `
    @switch (orden().estado) {
      @case ('cerrada') {
        <section class="cw-bloque">
          <h2><ion-icon name="lock-closed-outline" /> Orden cerrada y firmada</h2>
          @if (orden().informeNumero; as n) {
            <p class="informe">Informe N.° <strong>{{ n }}</strong></p>
          }
          @if (orden().informe.firmaCliente) {
            <img class="firma" [src]="orden().informe.firmaCliente" alt="Firma del cliente" />
          }
          <p>{{ orden().informe.firmaNombre }}{{ orden().informe.firmaDni ? ' · DNI ' + orden().informe.firmaDni : '' }}</p>
          <p class="cw-suave">El PDF del informe se descarga desde la web (Servicios).</p>
        </section>
      }
      @case ('por_firmar') {
        <section class="cw-bloque">
          <h2>Conformidad de {{ cliente() || 'el cliente' }}</h2>
          <p class="cw-suave">Pide al cliente que revise el trabajo y firme con el dedo.</p>
          <app-firma (firmada)="firmar($event)" />
          <ion-input class="campo" fill="outline" labelPlacement="stacked" label="Nombre de quien firma *" [maxlength]="120"
            [value]="orden().informe.firmaNombre ?? ''" (ionInput)="dato('firmaNombre', $event.detail.value)" />
          <ion-input class="campo" fill="outline" labelPlacement="stacked" label="DNI" inputmode="numeric" [maxlength]="12"
            [value]="orden().informe.firmaDni ?? ''" (ionInput)="dato('firmaDni', $event.detail.value)" />
          @if (orden().informe.firmaCliente) {
            <p class="cw-suave">✔ Firma registrada.</p>
          }
        </section>
        <div class="cw-acciones">
          @if (!red.enLinea()) {
            <div class="cw-aviso">Para cerrar necesitas señal. La firma queda guardada en el celular.</div>
          }
          <ion-button expand="block" color="success" (click)="cerrar()" [disabled]="cerrando() || !red.enLinea()">
            @if (cerrando()) {
              <ion-spinner name="crescent" />
            } @else {
              <ion-icon slot="start" name="checkmark-done-outline" /> Cerrar orden
            }
          </ion-button>
        </div>
      }
      @default {
        <div class="cw-aviso info">La firma se pide al terminar el trabajo (botón «Terminar trabajo»).</div>
      }
    }
  `,
  styles: `
    .campo { margin-top: 12px; }
    .firma { width: 100%; max-height: 10rem; object-fit: contain; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; }
    h2 { display: flex; align-items: center; gap: 6px; }
    .informe { margin: 0 0 10px; font-size: 1.05rem; color: var(--cw-texto, #0f172a); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CierreOrden {
  private readonly store = inject(OrdenesStore);
  private readonly avisos = inject(AvisosService);
  private readonly alertas = inject(AlertController);
  protected readonly red = inject(RedService);

  readonly orden = input.required<OrdenTrabajo>();
  readonly cliente = input('');
  protected readonly cerrando = signal(false);
  protected readonly falta = computed(() => faltaPara('cerrar', this.orden().informe));

  constructor() {
    addIcons({ checkmarkDoneOutline, lockClosedOutline });
  }

  protected firmar(png: string | null) {
    this.store.cambiarInforme(this.orden().id, { firmaCliente: png ?? '' });
  }

  protected dato(campo: 'firmaNombre' | 'firmaDni', v: string | null | undefined) {
    this.store.cambiarInforme(this.orden().id, { [campo]: (v ?? '').slice(0, campo === 'firmaNombre' ? 120 : 12) });
  }

  protected async cerrar() {
    const falta = this.falta();
    if (falta) return this.avisos.error(falta);
    const a = await this.alertas.create({
      header: '¿Cerrar la orden?',
      message: 'Queda firmada y ya no se podrá cambiar.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Cerrar orden', role: 'confirm' },
      ],
    });
    await a.present();
    if ((await a.onDidDismiss()).role !== 'confirm') return;
    this.cerrando.set(true);
    const ok = await this.store.cerrar(this.orden().id);
    this.cerrando.set(false);
    if (ok) {
      // Del store (ya trae lo que respondió el servidor); el input se actualiza recién en el siguiente ciclo
      const n = this.store.orden(this.orden().id)?.informeNumero;
      this.avisos.ok(n ? `${this.orden().numero} cerrada · Informe N.° ${n}` : `${this.orden().numero} cerrada.`);
    }
  }
}
