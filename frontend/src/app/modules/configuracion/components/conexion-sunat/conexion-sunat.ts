import { DatePipe } from '@angular/common';
import { Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { mensajeError } from '../../../../core/api/errores';
import { CpeApi } from '../../../finanzas/services/cpe-api.service';
import { GuiasApi, type DatosConexion, type EstadoConexion } from '../../../logistica/services/guias-api.service';

/**
 * Conexión de la empresa con SUNAT para emitir comprobantes de pago y guías de remisión electrónicas.
 * Los secretos se escriben aquí y viajan una sola vez al servidor, que los guarda cifrados:
 * nunca se vuelven a mostrar.
 */
@Component({
  selector: 'app-conexion-sunat',
  imports: [FormsModule, DatePipe],
  template: `
    <section class="lg-card">
      <div class="lg-card__head">
        <div><h3>Conexión con SUNAT</h3><p>Para emitir facturas, boletas, notas y guías de remisión electrónicas</p></div>
        @if (estado()?.configurado) {
          <span class="lg-chip" [class]="estado()?.probadoOk === false ? 'agotado' : estado()?.probadoOk ? 'ok' : 'bajo'">
            {{ estado()?.probadoOk === false ? 'Con error' : estado()?.probadoOk ? 'Conectada' : 'Sin probar' }}
          </span>
        }
      </div>

      @if (estado(); as e) {
        @if (e.configurado) {
          <dl>
            <dt>Usuario SOL</dt><dd>{{ e.usuarioSol }}{{ e.clientId ? ' · client_id ' + e.clientId : ' · sin client_id (no emite guías)' }}</dd>
            <dt>Series</dt><dd>Facturas {{ e.serieFactura || 'F001' }} · Boletas {{ e.serieBoleta || 'B001' }} · Guías {{ e.serie || 'T001' }}</dd>
            <dt>Certificado</dt><dd>{{ e.certTitular }}{{ e.certRuc ? ' · RUC ' + e.certRuc : '' }} · vence {{ fecha(e.certVence ?? null) }}</dd>
            @if (e.probadoEn) { <dt>Última prueba</dt><dd>{{ e.probadoEn | date: 'dd/MM/yyyy HH:mm' }} · {{ e.probadoMensaje }}</dd> }
          </dl>
        } @else {
          <ol class="pasos">
            <li>En SUNAT Operaciones en Línea crea un <b>usuario secundario SOL</b> con el perfil de emisión de comprobantes electrónicos (y de guías, si las vas a emitir).</li>
            <li>Ten a mano el <b>certificado digital</b> de la empresa (archivo .pfx o .p12) y su contraseña.</li>
            <li>Solo para guías de remisión: en <b>Credenciales de API SUNAT</b> registra la aplicación y copia el <b>client_id</b> y el <b>client_secret</b>.</li>
            <li>La empresa debe estar inscrita en SUNAT como emisor electrónico desde su propio sistema (SEE - Del contribuyente).</li>
          </ol>
        }

        @if (puedeEditar() && !abierto()) {
          <div class="barra">
            @if (e.configurado) {
              <button type="button" class="lg-cta lg-cta--suave" (click)="probar()" [disabled]="ocupado()"><i [class]="ocupado() ? 'pi pi-spin pi-spinner' : 'pi pi-bolt'"></i> Probar conexión</button>
              <button type="button" class="lg-cta lg-cta--suave" (click)="probarBeta()" [disabled]="ocupado()" title="Envía una factura de prueba al ambiente beta de SUNAT, sin valor legal"><i class="pi pi-file-check"></i> Probar factura (beta)</button>
            }
            <span class="espacio"></span>
            <button type="button" class="lg-cta" [class.lg-cta--suave]="e.configurado" (click)="abierto.set(true)">
              <i [class]="e.configurado ? 'pi pi-pencil' : 'pi pi-link'"></i> {{ e.configurado ? 'Cambiar datos' : 'Configurar conexión' }}
            </button>
          </div>
        }

        @if (puedeEditar() && abierto()) {
          <form class="lg-form" (ngSubmit)="guardar()" autocomplete="off">
            <div><label for="s-cid">client_id (solo guías)</label><input id="s-cid" name="cid" maxlength="64" autocomplete="off" [placeholder]="e.configurado ? 'Guardado (escribe para cambiarlo)' : ''" [(ngModel)]="d.clientId" /></div>
            <div><label for="s-csec">client_secret (solo guías)</label><input id="s-csec" name="csec" type="password" autocomplete="new-password" maxlength="200" [placeholder]="e.configurado ? 'Guardado (escribe para cambiarlo)' : ''" [(ngModel)]="d.clientSecret" /></div>
            <div><label for="s-usu">Usuario secundario SOL</label><input id="s-usu" name="usu" maxlength="12" autocomplete="off" [(ngModel)]="d.usuarioSol" (ngModelChange)="d.usuarioSol = $event.toUpperCase()" /></div>
            <div><label for="s-cla">Clave SOL de ese usuario</label><input id="s-cla" name="cla" type="password" autocomplete="new-password" maxlength="60" [placeholder]="e.configurado ? 'Guardada (escribe para cambiarla)' : ''" [(ngModel)]="d.claveSol" /></div>
            <div><label for="s-cer">Certificado digital (.pfx / .p12)</label><input id="s-cer" name="cer" type="file" accept=".pfx,.p12,application/x-pkcs12" (change)="leerArchivo($event)" /></div>
            <div><label for="s-cpw">Contraseña del certificado</label><input id="s-cpw" name="cpw" type="password" autocomplete="new-password" maxlength="100" [(ngModel)]="d.certificadoClave" [disabled]="!d.certificado" /></div>
            <div><label for="s-sfa">Serie de facturas</label><input id="s-sfa" name="sfa" maxlength="4" [(ngModel)]="d.serieFactura" (ngModelChange)="d.serieFactura = $event.toUpperCase()" /></div>
            <div><label for="s-sbo">Serie de boletas</label><input id="s-sbo" name="sbo" maxlength="4" [(ngModel)]="d.serieBoleta" (ngModelChange)="d.serieBoleta = $event.toUpperCase()" /></div>
            <div><label for="s-ser">Serie de guías</label><input id="s-ser" name="ser" maxlength="4" [(ngModel)]="d.serie" (ngModelChange)="d.serie = $event.toUpperCase()" /></div>
            <div><label for="s-pub">Ubigeo del almacén</label><input id="s-pub" name="pub" inputmode="numeric" maxlength="6" [(ngModel)]="d.partidaUbigeo" /></div>
            <div class="full"><label for="s-pdi">Dirección de partida habitual</label><input id="s-pdi" name="pdi" maxlength="200" [(ngModel)]="d.partidaDireccion" /></div>
            @if (error(); as er) { <p class="full error"><i class="pi pi-exclamation-circle"></i> {{ er }}</p> }
            <div class="full barra">
              @if (e.configurado) {
                <button type="button" class="lg-cta lg-cta--suave peligro" (click)="quitar()" [disabled]="ocupado()">{{ confirmarQuitar() ? 'Confirmar: borrar credenciales' : 'Desconectar' }}</button>
              }
              <span class="espacio"></span>
              <button type="button" class="lg-cta lg-cta--suave" (click)="cerrar()" [disabled]="ocupado()">Cancelar</button>
              <button type="submit" class="lg-cta" [disabled]="ocupado()"><i class="pi pi-lock"></i> Guardar conexión</button>
            </div>
          </form>
          <p class="nota">Las credenciales se guardan cifradas y no se vuelven a mostrar. Si dejas una clave en blanco, se mantiene la guardada.</p>
        } @else if (puedeEditar() && e.configurado) {
          <p class="nota">"Probar conexión" solo valida el acceso. "Probar factura (beta)" firma una factura de ejemplo con el certificado y la envía al ambiente de pruebas de SUNAT, sin valor legal.</p>
        } @else {
          <p class="nota">La conexión la registra el dueño o un administrador.</p>
        }
      }
    </section>
  `,
  styles: `
    dl { display: grid; grid-template-columns: 9rem 1fr; gap: 0.3rem 1rem; margin: 0 0 1rem; font-size: 0.86rem; }
    dt { color: var(--lg-muted); }
    dd { margin: 0; word-break: break-word; }
    .pasos { margin: 0 0 1rem; padding-left: 1.2rem; font-size: 0.86rem; display: grid; gap: 0.3rem; }
    input { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    input[type='file'] { padding: 0.4rem; }
    .barra { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; }
    .espacio { flex: 1; }
    .peligro { color: var(--lg-danger); }
    .error { color: var(--lg-danger); margin: 0; font-size: 0.86rem; }
    .nota { font-size: 0.78rem; color: var(--lg-muted); margin: 0.6rem 0 0; }
  `,
})
export class ConexionSunat implements OnInit {
  private readonly api = inject(GuiasApi);
  private readonly cpe = inject(CpeApi);
  private readonly avisos = inject(MessageService);

  /** Lo decide la pantalla de Configuración (dueño o administrador). */
  readonly puedeEditar = input(false);
  protected readonly confirmarQuitar = signal(false);

  protected readonly estado = signal<EstadoConexion | null>(null);
  protected readonly ocupado = signal(false);
  /** El formulario se abre solo al configurar o cambiar datos: así la tarjeta queda compacta. */
  protected readonly abierto = signal(false);
  protected readonly error = signal<string | null>(null);
  protected d: DatosConexion = this.vacio();

  private vacio(e?: EstadoConexion | null): DatosConexion {
    return {
      clientId: '',
      clientSecret: '',
      usuarioSol: e?.usuarioSol ?? '',
      claveSol: '',
      certificado: '',
      certificadoClave: '',
      serie: e?.serie || 'T001',
      serieFactura: e?.serieFactura || 'F001',
      serieBoleta: e?.serieBoleta || 'B001',
      partidaUbigeo: e?.partidaUbigeo ?? '',
      partidaDireccion: e?.partidaDireccion ?? '',
    };
  }

  async ngOnInit() {
    try {
      const e = await this.api.conexion();
      this.estado.set(e);
      this.d = this.vacio(e);
    } catch {
      this.estado.set({ configurado: false });
    }
  }

  /** Cierra el formulario sin guardar: descarta lo escrito (incluidas las claves). */
  protected cerrar() {
    this.d = this.vacio(this.estado());
    this.error.set(null);
    this.confirmarQuitar.set(false);
    this.abierto.set(false);
  }

  protected fecha(f: string | null) {
    return f ? f.split('-').reverse().join('/') : '—';
  }

  protected leerArchivo(ev: Event) {
    const archivo = (ev.target as HTMLInputElement).files?.[0];
    if (!archivo) return;
    if (archivo.size > 250_000) {
      this.error.set('El certificado pesa demasiado: debe ser el archivo .pfx o .p12.');
      return;
    }
    const lector = new FileReader();
    lector.onload = () => {
      const url = String(lector.result ?? '');
      this.d.certificado = url.slice(url.indexOf(',') + 1);
      this.error.set(null);
    };
    lector.readAsDataURL(archivo);
  }

  protected async guardar() {
    const d = this.d;
    const nuevo = !this.estado()?.configurado;
    const clientId = (d.clientId ?? '').trim();
    let er: string | null = null;
    if (clientId && !/^[A-Za-z0-9-]{8,64}$/.test(clientId)) er = 'Copia el client_id tal como lo muestra SUNAT.';
    else if (!/^[A-Z0-9]{3,12}$/.test(d.usuarioSol)) er = 'El usuario SOL tiene de 3 a 12 letras o números.';
    else if (nuevo && (!d.claveSol || !d.certificado)) er = 'Completa la clave SOL y el certificado digital.';
    else if (nuevo && clientId && !d.clientSecret) er = 'Con el client_id va también el client_secret.';
    else if (!/^F[A-Z0-9]{3}$/.test(d.serieFactura ?? '')) er = 'La serie de facturas empieza con F y tiene 4 caracteres (ej. F001).';
    else if (!/^B[A-Z0-9]{3}$/.test(d.serieBoleta ?? '')) er = 'La serie de boletas empieza con B y tiene 4 caracteres (ej. B001).';
    else if (!/^T[A-Z0-9]{3}$/.test(d.serie)) er = 'La serie empieza con T y tiene 4 caracteres (ej. T001).';
    else if (d.partidaUbigeo && !/^\d{6}$/.test(d.partidaUbigeo)) er = 'El ubigeo tiene 6 dígitos.';
    this.error.set(er);
    if (er) return;

    const datos: DatosConexion = { usuarioSol: d.usuarioSol, serie: d.serie, serieFactura: d.serieFactura, serieBoleta: d.serieBoleta, partidaUbigeo: d.partidaUbigeo, partidaDireccion: d.partidaDireccion?.trim() };
    if (clientId) datos.clientId = clientId;
    if (d.clientSecret) datos.clientSecret = d.clientSecret.trim();
    if (d.claveSol) datos.claveSol = d.claveSol;
    if (d.certificado) {
      datos.certificado = d.certificado;
      datos.certificadoClave = d.certificadoClave;
    }
    this.ocupado.set(true);
    try {
      const e = await this.api.guardarConexion(datos);
      this.estado.set(e);
      this.d = this.vacio(e);
      this.abierto.set(false);
      this.avisos.add({ severity: 'success', summary: 'Conexión guardada', detail: 'Usa "Probar conexión" para validar el acceso con SUNAT.', life: 5000 });
    } catch (err) {
      this.error.set(mensajeError(err) ?? 'No se pudo guardar.');
    } finally {
      this.ocupado.set(false);
    }
  }

  protected async probar() {
    this.ocupado.set(true);
    try {
      const r = await this.api.probarConexion();
      this.avisos.add({ severity: r.ok ? 'success' : 'error', summary: r.ok ? 'Conexión correcta' : 'SUNAT no aceptó el acceso', detail: r.mensaje, life: 7000 });
      this.estado.set(await this.api.conexion());
    } catch (err) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo probar', detail: mensajeError(err), life: 6000 });
    } finally {
      this.ocupado.set(false);
    }
  }

  protected async probarBeta() {
    this.ocupado.set(true);
    try {
      const r = await this.cpe.probarBeta();
      this.avisos.add({ severity: r.ok ? 'success' : 'error', summary: r.ok ? 'Factura de prueba aceptada' : 'La factura de prueba no pasó', detail: r.mensaje, life: 9000 });
    } catch (err) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo probar', detail: mensajeError(err), life: 6000 });
    } finally {
      this.ocupado.set(false);
    }
  }

  protected async quitar() {
    if (!this.confirmarQuitar()) {
      this.confirmarQuitar.set(true);
      setTimeout(() => this.confirmarQuitar.set(false), 5000);
      return;
    }
    this.confirmarQuitar.set(false);
    this.ocupado.set(true);
    try {
      await this.api.quitarConexion();
      this.estado.set({ configurado: false });
      this.d = this.vacio();
      this.abierto.set(false);
      this.avisos.add({ severity: 'success', summary: 'Conexión eliminada', life: 3000 });
    } catch (err) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo desconectar', detail: mensajeError(err), life: 5000 });
    } finally {
      this.ocupado.set(false);
    }
  }
}
