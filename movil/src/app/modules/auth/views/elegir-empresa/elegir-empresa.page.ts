import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { EmpresaActualService } from '../../../../core/empresa/empresa-actual.service';

/** Solo aparece si la cuenta pertenece a más de una empresa. */
@Component({
  selector: 'app-elegir-empresa',
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonLabel],
  template: `
    <ion-header>
      <ion-toolbar><ion-title>Elige la empresa</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list inset>
        @for (e of empresa.empresas(); track e.id) {
          <ion-item button detail (click)="elegir(e.id)">
            <ion-label>
              <h2>{{ e.razonSocial }}</h2>
              @if (e.ruc) {
                <p>RUC {{ e.ruc }}</p>
              }
            </ion-label>
          </ion-item>
        }
      </ion-list>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ElegirEmpresaPage {
  protected readonly empresa = inject(EmpresaActualService);
  private readonly router = inject(Router);

  constructor() {
    void this.empresa.asegurar().catch(() => undefined);
  }

  protected elegir(id: string) {
    this.empresa.elegir(id);
    void this.router.navigateByUrl('/app/ordenes', { replaceUrl: true });
  }
}
