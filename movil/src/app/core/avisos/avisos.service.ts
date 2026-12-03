import { inject, Injectable } from '@angular/core';
import { ToastController } from '@ionic/angular/toast-controller';

/** Mensajes cortos abajo de la pantalla (encima de las pestañas). */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  private readonly toast = inject(ToastController);

  ok(texto: string) {
    void this.mostrar(texto, 'success', 2500);
  }
  error(texto: string) {
    void this.mostrar(texto, 'danger', 5000);
  }
  info(texto: string) {
    void this.mostrar(texto, 'dark', 3500);
  }

  private async mostrar(message: string, color: string, duration: number) {
    const t = await this.toast.create({ message, color, duration, position: 'bottom', positionAnchor: 'barra-pestanas', buttons: [{ icon: 'close', role: 'cancel' }] });
    await t.present();
  }
}
