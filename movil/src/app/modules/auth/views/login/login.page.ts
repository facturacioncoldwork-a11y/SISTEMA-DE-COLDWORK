import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonInputPasswordToggle } from '@ionic/angular/ion-input-password-toggle';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { addIcons } from 'ionicons';
import { snowOutline } from 'ionicons/icons';
import { AuthService } from '../../../../core/auth/auth.service';
import { getConfig } from '../../../../core/config/runtime-config';

/** Ingreso con la misma cuenta (correo y contraseña) que el técnico usa en la web. */
@Component({
  selector: 'app-login',
  imports: [FormsModule, IonContent, IonInput, IonInputPasswordToggle, IonButton, IonSpinner, IonIcon],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected correo = '';
  protected clave = '';
  protected readonly entrando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly entorno = getConfig().entorno;

  constructor() {
    addIcons({ snowOutline });
  }

  protected async entrar() {
    if (!this.correo.trim() || !this.clave) {
      this.error.set('Escribe tu correo y tu contraseña.');
      return;
    }
    this.entrando.set(true);
    this.error.set(null);
    const error = await this.auth.entrar(this.correo, this.clave);
    this.entrando.set(false);
    if (error) {
      this.error.set(error);
      return;
    }
    this.clave = '';
    await this.router.navigateByUrl('/app/ordenes', { replaceUrl: true });
  }
}
