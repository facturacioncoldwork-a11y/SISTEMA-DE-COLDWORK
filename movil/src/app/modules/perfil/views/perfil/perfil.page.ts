import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular/alert-controller';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { AuthService } from '../../../../core/auth/auth.service';
import { getConfig } from '../../../../core/config/runtime-config';
import { EmpresaActualService } from '../../../../core/empresa/empresa-actual.service';
import { RedService } from '../../../../core/red/red.service';
import { OrdenesStore } from '../../../ordenes/services/ordenes-store.service';

@Component({
  selector: 'app-perfil',
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonLabel, IonButton],
  template: `
    <ion-header>
      <ion-toolbar><ion-title>Perfil</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list inset>
        <ion-item>
          <ion-label>
            <h2>{{ auth.nombre() || 'Técnico' }}</h2>
            <p>{{ auth.usuario()?.email }}</p>
          </ion-label>
        </ion-item>
        <ion-item [button]="empresa.empresas().length > 1" [detail]="empresa.empresas().length > 1" (click)="cambiarEmpresa()">
          <ion-label>
            <p>Empresa</p>
            <h2>{{ empresa.actual()?.razonSocial }}</h2>
          </ion-label>
        </ion-item>
        <ion-item>
          <ion-label>
            <p>Conexión</p>
            <h2>{{ red.enLinea() ? 'En línea' : 'Sin señal' }}{{ ordenes.pendientes().size ? ' · ' + ordenes.pendientes().size + ' por enviar' : '' }}</h2>
          </ion-label>
        </ion-item>
      </ion-list>

      <div class="cw-acciones">
        @if (ordenes.pendientes().size && red.enLinea()) {
          <ion-button expand="block" fill="outline" (click)="ordenes.reenviarPendientes()">Enviar cambios pendientes</ion-button>
        }
        <ion-button expand="block" color="danger" fill="outline" (click)="salir()">Cerrar sesión</ion-button>
        <p class="cw-suave version">COLDWORK Técnicos · {{ entorno }}</p>
      </div>
    </ion-content>
  `,
  styles: `.version { text-align: center; margin-top: 20px; }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PerfilPage {
  protected readonly auth = inject(AuthService);
  protected readonly empresa = inject(EmpresaActualService);
  protected readonly ordenes = inject(OrdenesStore);
  protected readonly red = inject(RedService);
  private readonly router = inject(Router);
  private readonly alertas = inject(AlertController);
  protected readonly entorno = getConfig().entorno;

  protected cambiarEmpresa() {
    if (this.empresa.empresas().length > 1) void this.router.navigateByUrl('/empresa');
  }

  protected async salir() {
    const pendientes = this.ordenes.pendientes().size;
    const a = await this.alertas.create({
      header: '¿Cerrar sesión?',
      message: pendientes
        ? `Hay ${pendientes} orden(es) con cambios SIN ENVIAR. Si cierras sesión ahora, esos cambios se pierden.`
        : 'Se borrarán del celular las órdenes guardadas.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Cerrar sesión', role: 'destructive' },
      ],
    });
    await a.present();
    if ((await a.onDidDismiss()).role !== 'destructive') return;
    this.ordenes.limpiar();
    this.empresa.limpiar();
    await this.auth.salir();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
