import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { IonBackButton } from '@ionic/angular/ion-back-button';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonCheckbox } from '@ionic/angular/ion-checkbox';
import { IonContent } from '@ionic/angular/ion-content';
import { IonFooter } from '@ionic/angular/ion-footer';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonProgressBar } from '@ionic/angular/ion-progress-bar';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { addIcons } from 'ionicons';
import {
  callOutline,
  cameraOutline,
  chatbubblesOutline,
  checkmarkDoneOutline,
  clipboardOutline,
  cloudUploadOutline,
  createOutline,
  documentTextOutline,
  navigateOutline,
  playOutline,
  stopCircleOutline,
} from 'ionicons/icons';
import { AvisosService } from '../../../../core/avisos/avisos.service';
import { ChatOrden } from '../../components/chat-orden/chat-orden';
import { CierreOrden } from '../../components/cierre-orden/cierre-orden';
import { FotosOrden } from '../../components/fotos-orden/fotos-orden';
import { InformeCampo } from '../../components/informe-campo/informe-campo';
import { ATS, ESTADOS_ORDEN, PRIORIDADES, TIPOS_SERVICIO } from '../../data/catalogos';
import { OrdenesStore } from '../../services/ordenes-store.service';
import { ahoraLocal, avance, faltaPara } from '../../utils/ordenes';

type Seccion = 'resumen' | 'informe' | 'fotos' | 'cierre' | 'chat';

/**
 * Orden de trabajo en campo. El técnico la llena en el orden del servicio:
 * ATS → Empezar → mediciones, diagnóstico y trabajos → fotos → Terminar → firma del cliente → Cerrar.
 */
@Component({
  selector: 'app-detalle-orden',
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonBackButton,
    IonContent,
    IonFooter,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonBadge,
    IonButton,
    IonIcon,
    IonCheckbox,
    IonProgressBar,
    InformeCampo,
    FotosOrden,
    CierreOrden,
    ChatOrden,
  ],
  templateUrl: './detalle.page.html',
  styleUrl: './detalle.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetalleOrdenPage {
  protected readonly store = inject(OrdenesStore);
  private readonly avisos = inject(AvisosService);

  /** Id de la ruta (/app/ordenes/:id). */
  readonly id = input.required<string>();

  protected readonly orden = computed(() => this.store.orden(this.id()));
  protected readonly cliente = computed(() => this.store.cliente(this.orden()?.clienteId ?? ''));
  protected readonly equipo = computed(() => this.store.equipo(this.orden()?.equipoId ?? ''));
  protected readonly cerrada = computed(() => this.orden()?.estado === 'cerrada');
  protected readonly avance = computed(() => (this.orden() ? avance(this.orden()!.informe) : 0));
  protected readonly seccion = signal<Seccion>('resumen');
  private readonly contenido = viewChild(IonContent);

  protected readonly ats = ATS;
  protected readonly estados = ESTADOS_ORDEN;
  protected readonly prioridades = PRIORIDADES;
  protected readonly tipos = TIPOS_SERVICIO;

  constructor() {
    addIcons({
      playOutline,
      stopCircleOutline,
      checkmarkDoneOutline,
      callOutline,
      navigateOutline,
      cloudUploadOutline,
      documentTextOutline,
      clipboardOutline,
      cameraOutline,
      createOutline,
      chatbubblesOutline,
    });
    // Cada sección empieza arriba (si no, se abre a media página con el desplazamiento de la anterior)
    effect(() => {
      this.seccion();
      void this.contenido()?.scrollToTop(0);
    });
  }

  protected marcarAts(clave: string, valor: boolean) {
    const o = this.orden();
    if (o) this.store.cambiarInforme(o.id, { ats: { ...o.informe.ats, [clave]: valor } });
  }

  protected empezar() {
    const o = this.orden();
    if (!o) return;
    const falta = faltaPara('empezar', o.informe);
    if (falta) return this.avisos.error(falta);
    this.store.cambiarEstado(o.id, 'en_curso', { inicio: ahoraLocal() });
    this.seccion.set('informe');
  }

  protected terminar() {
    const o = this.orden();
    if (!o) return;
    const falta = faltaPara('terminar', o.informe);
    if (falta) {
      this.seccion.set('informe');
      return this.avisos.error(falta);
    }
    this.store.cambiarEstado(o.id, 'por_firmar', { fin: ahoraLocal() });
    this.seccion.set('cierre');
  }

  /** Enlace a Google Maps con la dirección (abre la app de mapas del celular). */
  protected mapa(direccion: string) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(direccion)}`;
  }

  protected telefono(t: string) {
    return `tel:${t.replace(/[^\d+]/g, '')}`;
  }
}
