import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonProgressBar } from '@ionic/angular/ion-progress-bar';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToggle } from '@ionic/angular/ion-toggle';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import type { RefresherCustomEvent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cloudOfflineOutline, cloudUploadOutline, clipboardOutline, documentTextOutline, locationOutline, refreshOutline, timeOutline } from 'ionicons/icons';
import { EmpresaActualService } from '../../../../core/empresa/empresa-actual.service';
import { RedService } from '../../../../core/red/red.service';
import { ESTADOS_ORDEN, PRIORIDADES, TIPOS_SERVICIO } from '../../data/catalogos';
import { OrdenesStore } from '../../services/ordenes-store.service';
import { avance, etiquetaFecha } from '../../utils/ordenes';

/** Órdenes asignadas al técnico: primero lo que está en curso, luego por fecha. */
@Component({
  selector: 'app-lista-ordenes',
  imports: [
    RouterLink,
    DatePipe,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonRefresher,
    IonRefresherContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonBadge,
    IonIcon,
    IonProgressBar,
    IonToggle,
  ],
  templateUrl: './lista.page.html',
  styleUrl: './lista.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListaOrdenesPage {
  protected readonly store = inject(OrdenesStore);
  protected readonly empresa = inject(EmpresaActualService);
  protected readonly red = inject(RedService);

  protected readonly vista = signal<'abiertas' | 'cerradas'>('abiertas');
  protected readonly estados = ESTADOS_ORDEN;
  protected readonly prioridades = PRIORIDADES;
  protected readonly tipos = TIPOS_SERVICIO;
  protected readonly avance = avance;
  protected readonly etiquetaFecha = etiquetaFecha;

  constructor() {
    addIcons({ refreshOutline, cloudOfflineOutline, cloudUploadOutline, clipboardOutline, documentTextOutline, locationOutline, timeOutline });
  }

  protected async refrescar(ev: RefresherCustomEvent) {
    await this.store.recargar();
    await ev.target.complete();
  }
}
