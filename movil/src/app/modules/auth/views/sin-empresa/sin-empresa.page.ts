import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { addIcons } from 'ionicons';
import { businessOutline } from 'ionicons/icons';
import { AuthService } from '../../../../core/auth/auth.service';
import { EmpresaActualService } from '../../../../core/empresa/empresa-actual.service';

/** La cuenta existe pero nadie la invitó a una empresa. */
@Component({
  selector: 'app-sin-empresa',
  imports: [IonContent, IonButton, IonIcon],
  template: `
    <ion-content class="ion-padding">
      <div class="cw-vacio">
        <ion-icon name="business-outline" aria-hidden="true" />
        <h2>Aún no tienes acceso</h2>
        <p>Tu cuenta <strong>{{ auth.usuario()?.email }}</strong> no pertenece a ninguna empresa. Pide al administrador que te invite con este correo y te dé el área Técnica.</p>
        <ion-button expand="block" (click)="reintentar()">Ya me invitaron</ion-button>
        <ion-button expand="block" fill="clear" color="medium" (click)="salir()">Cerrar sesión</ion-button>
      </div>
    </ion-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SinEmpresaPage {
  protected readonly auth = inject(AuthService);
  private readonly empresa = inject(EmpresaActualService);
  private readonly router = inject(Router);

  constructor() {
    addIcons({ businessOutline });
  }

  protected async reintentar() {
    const lista = await this.empresa.recargar().catch(() => []);
    if (lista.length) await this.router.navigateByUrl('/app/ordenes', { replaceUrl: true });
  }

  protected async salir() {
    await this.auth.salir();
    this.empresa.limpiar();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
