import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInputOtp } from '@ionic/angular/ion-input-otp';
import { IonRefresher } from '@ionic/angular/ion-refresher';
import { IonRefresherContent } from '@ionic/angular/ion-refresher-content';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import type { RefresherCustomEvent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { keypadOutline, locationOutline, logInOutline, logOutOutline } from 'ionicons/icons';
import { mensajeError } from '../../../../core/api/errores';
import { AuthService } from '../../../../core/auth/auth.service';
import { AvisosService } from '../../../../core/avisos/avisos.service';
import { hoy } from '../../../ordenes/utils/ordenes';
import { AsistenciaApi, type HorarioApi, type Marca } from '../../services/asistencia-api.service';

/**
 * Marcar entrada y salida desde el celular:
 *  - Con GPS: el servidor valida la ubicación (el personal del área técnica puede marcar en campo).
 *  - Con el código de 6 dígitos de la tablet de la oficina.
 * La hora la pone el servidor; el celular no puede elegirla.
 */
@Component({
  selector: 'app-marcar',
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonIcon, IonSpinner, IonInputOtp, IonRefresher, IonRefresherContent],
  templateUrl: './marcar.page.html',
  styleUrl: './marcar.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarcarPage {
  private readonly api = inject(AsistenciaApi);
  private readonly auth = inject(AuthService);
  private readonly avisos = inject(AvisosService);

  protected readonly horario = signal<HorarioApi | null>(null);
  protected readonly marca = signal<Marca | null>(null);
  protected readonly cargando = signal(false);
  protected readonly marcando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly codigo = signal('');

  protected readonly accion = computed(() => (this.marca()?.salida ? 'listo' : this.marca()?.entrada ? 'salida' : 'entrada'));
  protected readonly conGps = computed(() => this.horario()?.metodos.includes('gps') ?? true);
  protected readonly conCodigo = computed(() => this.horario()?.metodos.includes('codigo') ?? false);
  protected readonly hoy = hoy();

  constructor() {
    addIcons({ locationOutline, keypadOutline, logInOutline, logOutOutline });
    void this.cargar();
  }

  protected async refrescar(ev: RefresherCustomEvent) {
    await this.cargar();
    await ev.target.complete();
  }

  private async cargar() {
    this.cargando.set(true);
    try {
      const d = hoy();
      const [h, m] = await Promise.all([this.api.horario(), this.api.marcas(d, d)]);
      this.horario.set(h);
      const yo = this.auth.usuario()?.id;
      this.marca.set(m.marcas.find((x) => x.trabajadorId === yo && x.fecha === d) ?? null);
      this.error.set(null);
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  protected async marcarGps() {
    this.marcando.set(true);
    try {
      const u = await this.api.ubicacion();
      const r = await this.api.marcar({ metodo: 'gps', lat: u.lat, lng: u.lng });
      this.avisos.ok(`${r.accion === 'entrada' ? 'Entrada' : 'Salida'} registrada a las ${r.hora}${r.lugar ? ' · ' + r.lugar : ''}`);
      await this.cargar();
    } catch (e) {
      this.avisos.error(mensajeError(e));
    } finally {
      this.marcando.set(false);
    }
  }

  protected async marcarCodigo() {
    const c = this.codigo();
    if (!/^\d{6}$/.test(c)) return this.avisos.error('El código tiene 6 dígitos.');
    this.marcando.set(true);
    try {
      const r = await this.api.marcar({ metodo: 'codigo', codigo: c });
      this.avisos.ok(`${r.accion === 'entrada' ? 'Entrada' : 'Salida'} registrada a las ${r.hora}`);
      this.codigo.set('');
      await this.cargar();
    } catch (e) {
      this.avisos.error(mensajeError(e));
    } finally {
      this.marcando.set(false);
    }
  }
}
