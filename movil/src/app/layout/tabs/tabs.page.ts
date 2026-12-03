import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { IonBadge } from '@ionic/angular/ion-badge';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonTabBar } from '@ionic/angular/ion-tab-bar';
import { IonTabButton } from '@ionic/angular/ion-tab-button';
import { IonTabs } from '@ionic/angular/ion-tabs';
import { addIcons } from 'ionicons';
import { clipboardOutline, personCircleOutline, timeOutline } from 'ionicons/icons';
import { OrdenesStore } from '../../modules/ordenes/services/ordenes-store.service';

/** Pestañas de abajo: Órdenes · Asistencia · Perfil. */
@Component({
  selector: 'app-tabs',
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonBadge],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom" id="barra-pestanas">
        <ion-tab-button tab="ordenes">
          <ion-icon name="clipboard-outline" />
          <ion-label>Órdenes</ion-label>
          @if (ordenes.deHoy()) {
            <ion-badge color="danger">{{ ordenes.deHoy() }}</ion-badge>
          }
        </ion-tab-button>
        <ion-tab-button tab="asistencia">
          <ion-icon name="time-outline" />
          <ion-label>Asistencia</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="perfil">
          <ion-icon name="person-circle-outline" />
          <ion-label>Perfil</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabsPage {
  protected readonly ordenes = inject(OrdenesStore);

  constructor() {
    addIcons({ clipboardOutline, timeOutline, personCircleOutline });
  }
}
