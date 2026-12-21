import { Component, computed, effect, inject, OnInit, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { mensajeError } from '../../../../core/api/errores';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { SupabaseService } from '../../../../core/supabase/services/supabase.service';
import { Logo } from '../../../../shared/components/logo/logo';
import type { Empresa } from '../../../empresas/models/empresa.model';
import { EmpresasService } from '../../../empresas/services/empresas.service';
import { TransferenciasApi } from '../../../finanzas/services/transferencias-api.service';
import { ConexionSunat } from '../../components/conexion-sunat/conexion-sunat';
import { ConexionIa } from '../../components/conexion-ia/conexion-ia';
import { NumeracionInformes } from '../../components/numeracion-informes/numeracion-informes';
import { ConfigEmpresaService, type ConfigEmpresa, type CuentaBancaria } from '../../services/config-empresa.service';

const RUC = /^(10|15|17|20)\d{9}$/;

/** Logo a PNG de máx. 900 × 300 px (conserva el fondo transparente). */
async function logoEnPng(archivo: File): Promise<Blob> {
  const img = await createImageBitmap(archivo);
  const escala = Math.min(1, 900 / img.width, 300 / img.height);
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(img.width * escala);
  lienzo.height = Math.round(img.height * escala);
  lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  img.close();
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo leer la imagen'))), 'image/png'));
}
const CUENTA = /^[0-9][0-9 -]{4,28}[0-9]$/;
/** Vacío, o 20 dígitos con guiones o espacios opcionales (como lo escriben los bancos). */
const CCI = /^$|^(?=(?:[^0-9]*[0-9]){20}[^0-9]*$)[0-9 -]+$/;

/**
 * Sistema → Configuración (dueño y administradores): datos de la empresa, contacto, cuentas
 * bancarias que salen en las cotizaciones, valores por defecto de las cotizaciones y seguridad.
 */
@Component({
  selector: 'app-configuracion',
  imports: [FormsModule, RouterLink, Logo, ConexionSunat, ConexionIa, NumeracionInformes],
  template: `
    <div class="lg">
      <header class="lg-hero">
        <div class="lg-hero__fila">
          <div>
            <div class="lg-hero__miga"><i class="pi pi-cog"></i> Sistema</div>
            <h1 class="lg-hero__titulo">Configuración</h1>
            <p class="lg-hero__sub">Datos de la empresa, cuentas bancarias y cotizaciones.</p>
          </div>
        </div>
      </header>

      <div class="lg-cuerpo">
        @if (!listo()) {
          <div class="lg-vacio"><i class="pi pi-spin pi-spinner"></i><h4>Cargando…</h4></div>
        } @else {
          <section class="lg-card logo-card">
            <div class="lg-card__head"><div><h3>Logo de la empresa</h3><p>Se usa en el menú y en los documentos</p></div></div>
            <div class="logo-fila">
              <div class="vista"><app-logo alto="4.2rem" /></div>
              <div class="logo-acciones">
                @if (puedeEditar()) {
                  <label class="lg-cta" [class.deshabilitado]="subiendoLogo()">
                    <i [class]="subiendoLogo() ? 'pi pi-spin pi-spinner' : 'pi pi-upload'"></i> {{ configSvc.config().logo ? 'Cambiar logo' : 'Subir logo' }}
                    <input type="file" accept="image/png,image/jpeg,image/webp" (change)="subirLogo($event)" [disabled]="subiendoLogo()" hidden />
                  </label>
                  @if (configSvc.config().logo) {
                    <button type="button" class="lg-cta lg-cta--suave" (click)="quitarLogo()" [disabled]="subiendoLogo()"><i class="pi pi-undo"></i> Volver al logo de COLDWORK</button>
                  }
                }
                <small>PNG o JPG horizontal, fondo blanco o transparente.</small>
              </div>
            </div>
          </section>

          <form class="rejilla" (ngSubmit)="guardar()">
            <section class="lg-card">
              <div class="lg-card__head"><div><h3>Datos de la empresa</h3><p>Salen en cotizaciones, órdenes de compra e informes</p></div></div>
              <div class="lg-form">
                <div class="full"><label for="c-rs">Razón social</label><input id="c-rs" name="rs" maxlength="200" [(ngModel)]="e.razonSocial" /></div>
                <div><label for="c-ruc">RUC</label><input id="c-ruc" name="ruc" inputmode="numeric" maxlength="11" [(ngModel)]="e.ruc" /></div>
                <div><label for="c-nc">Nombre comercial</label><input id="c-nc" name="nc" maxlength="120" [(ngModel)]="e.nombreComercial" /></div>
                <div class="full"><label for="c-dir">Dirección fiscal</label><input id="c-dir" name="dir" maxlength="250" [(ngModel)]="e.direccion" /></div>
                <div><label for="c-tel">Teléfono</label><input id="c-tel" name="tel" maxlength="30" [(ngModel)]="c.telefono" /></div>
                <div><label for="c-mail">Correo de contacto</label><input id="c-mail" name="mail" type="email" maxlength="120" [(ngModel)]="c.correo" /></div>
                <div class="full"><label for="c-web">Página web</label><input id="c-web" name="web" maxlength="120" placeholder="www.tuempresa.com" [(ngModel)]="c.web" /></div>
                <div><label for="c-rep">Firma por la empresa (nombre)</label><input id="c-rep" name="rep" maxlength="120" placeholder="Gerente general" [(ngModel)]="c.representanteNombre" /></div>
                <div><label for="c-repdni">DNI de quien firma</label><input id="c-repdni" name="repdni" inputmode="numeric" maxlength="8" [(ngModel)]="c.representanteDni" /></div>
              </div>
            </section>

            <section class="lg-card">
              <div class="lg-card__head"><div><h3>Cotizaciones</h3><p>Valores con los que empieza cada cotización nueva</p></div></div>
              <div class="lg-form">
                <div><label for="c-pre">Prefijo del número</label><input id="c-pre" name="pre" maxlength="8" [(ngModel)]="c.cotPrefijo" (ngModelChange)="c.cotPrefijo = $event.toUpperCase()" /></div>
                <div><span class="etiqueta">Así se verá</span><p class="ejemplo">{{ ejemplo() }}</p></div>
                <div><label for="c-vp">Validez de proyectos (días)</label><input id="c-vp" name="vp" type="number" min="1" max="365" [(ngModel)]="c.cotValidezProy" /></div>
                <div><label for="c-vs">Validez de servicios (días)</label><input id="c-vs" name="vs" type="number" min="1" max="365" [(ngModel)]="c.cotValidezServ" /></div>
                <div><label for="c-det">Detracción habitual (%)</label><input id="c-det" name="det" type="number" min="0" max="100" step="0.5" [(ngModel)]="c.cotDetraccion" /></div>
                <div><label for="c-oc">Correo para recibir órdenes</label><input id="c-oc" name="oc" type="email" maxlength="120" [(ngModel)]="c.correoOrdenes" /></div>
                <div class="full"><label for="c-not">Notas que van en el PDF</label><textarea id="c-not" name="not" rows="3" maxlength="1000" [(ngModel)]="c.cotNotas"></textarea></div>
              </div>
            </section>

            <section class="lg-card full">
              <div class="lg-card__head">
                <div><h3>Cuentas bancarias</h3><p>Salen en las cotizaciones para que el cliente pague</p></div>
                <button type="button" class="lg-cta lg-cta--suave" (click)="agregarCuenta()" [disabled]="c.cuentas.length >= 10"><i class="pi pi-plus"></i> Agregar cuenta</button>
              </div>
              @for (cu of c.cuentas; track $index; let i = $index) {
                <div class="cuenta">
                  <input [name]="'b' + i" maxlength="60" placeholder="Banco (ej. BCP)" [(ngModel)]="cu.banco" aria-label="Banco" />
                  <select [name]="'m' + i" [(ngModel)]="cu.moneda" aria-label="Moneda"><option value="PEN">Soles</option><option value="USD">Dólares</option></select>
                  <input [name]="'n' + i" maxlength="30" inputmode="numeric" placeholder="N.° de cuenta" [(ngModel)]="cu.numero" aria-label="Número de cuenta" />
                  <input [name]="'c' + i" maxlength="26" inputmode="numeric" placeholder="CCI (20 dígitos)" [(ngModel)]="cu.cci" aria-label="CCI" />
                  <button type="button" class="quitar" (click)="quitarCuenta(i)" aria-label="Quitar cuenta"><i class="pi pi-trash"></i></button>
                </div>
              } @empty {
                <p class="nota">Sin cuentas registradas.</p>
              }
              <div class="cuenta detraccion">
                <span class="etiqueta">Cuenta de detracciones (Banco de la Nación)</span>
                <input name="detNum" maxlength="30" inputmode="numeric" placeholder="N.° de cuenta" [(ngModel)]="c.cuentaDetraccion.numero" aria-label="Número de la cuenta de detracciones" />
                <input name="detCci" maxlength="26" inputmode="numeric" placeholder="CCI (opcional)" [(ngModel)]="c.cuentaDetraccion.cci" aria-label="CCI de la cuenta de detracciones" />
              </div>
            </section>

            <div class="full barra">
              @if (error(); as er) {
                <p class="error"><i class="pi pi-exclamation-circle"></i> {{ er }}</p>
              }
              <span class="espacio"></span>
              @if (!puedeEditar()) {
                <small class="nota">Solo el dueño o un administrador pueden cambiar la configuración.</small>
              }
              <button type="submit" class="lg-cta" [disabled]="guardando() || !puedeEditar()"><i [class]="guardando() ? 'pi pi-spin pi-spinner' : 'pi pi-check'"></i> Guardar cambios</button>
            </div>
          </form>

          @if (empresa.puede('logistica')) {
            <app-conexion-sunat class="bloque" [puedeEditar]="puedeEditar()" />
          }

          <!-- Tarjetas cortas en una fila: sin huecos al lado de la conexión con SUNAT -->
          <div class="rejilla cortas">
            <section class="lg-card">
              <div class="lg-card__head"><div><h3>Sesiones</h3><p>Dispositivos donde tu cuenta está abierta</p></div></div>
              <button type="button" class="lg-cta lg-cta--suave" (click)="salirDeTodo()"><i class="pi pi-sign-out"></i> Cerrar sesión en todos los dispositivos</button>
            </section>

            @if (empresa.puede('tecnica')) {
              <app-numeracion-informes [puedeEditar]="puedeEditar()" />
              <app-conexion-ia [puedeEditar]="puedeEditar()" />
            }

            @if (empresa.puede('finanzas')) {
              <section class="lg-card">
                <div class="lg-card__head"><div><h3>Firmas para transferencias</h3><p>Autorizan el dueño o un administrador</p></div></div>
                <div class="lg-form">
                  <div><label for="f-n">Firmas requeridas</label>
                    <select id="f-n" [(ngModel)]="firmas.firmas" [disabled]="!puedeEditar()"><option [ngValue]="1">Una firma</option><option [ngValue]="2">Dos firmas desde un monto</option></select>
                  </div>
                  @if (firmas.firmas === 2) {
                    <div><label for="f-m">Dos firmas desde (S/ o US$)</label><input id="f-m" type="number" min="0" step="100" [(ngModel)]="firmas.montoDosFirmas" [disabled]="!puedeEditar()" /></div>
                  }
                </div>
                @if (puedeEditar()) {
                  <button type="button" class="lg-cta lg-cta--suave mt" (click)="guardarFirmas()" [disabled]="guardando()"><i class="pi pi-check"></i> Guardar firmas</button>
                }
              </section>
            }

            <section class="lg-card">
              <div class="lg-card__head"><div><h3>Personas y accesos</h3><p>Quién entra y a qué áreas</p></div></div>
              @if (empresa.esDueno()) {
                <a class="lg-cta" routerLink="/equipo"><i class="pi pi-users"></i> Ir a Equipo y accesos</a>
              } @else {
                <p class="nota">Los accesos los da el dueño de la empresa.</p>
              }
            </section>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .rejilla { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; align-items: start; margin-bottom: 1rem; }
    .full { grid-column: 1 / -1; }
    @media (max-width: 900px) { .rejilla { grid-template-columns: 1fr; } }
    .rejilla.cortas { grid-template-columns: repeat(auto-fit, minmax(min(17rem, 100%), 1fr)); align-items: stretch; }
    .bloque { display: block; margin-bottom: 1rem; }
    input, select, textarea { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .etiqueta { display: block; font-size: 0.82rem; font-weight: 600; color: var(--lg-muted); }
    .ejemplo { margin: 0; padding: 0.55rem 0; font-family: ui-monospace, monospace; font-weight: 600; }
    .nota { font-size: 0.8rem; color: var(--lg-muted); margin: 0.6rem 0 0; }
    .cuenta { display: grid; grid-template-columns: 1.2fr 0.8fr 1.3fr 1.5fr auto; gap: 0.5rem; padding: 0.45rem 0; border-top: 1px solid var(--lg-line); }
    @media (max-width: 760px) { .cuenta { grid-template-columns: 1fr 1fr; } }
    .detraccion { grid-template-columns: 1.2fr 1.3fr 1.5fr; align-items: center; margin-top: 0.4rem; }
    .quitar { border: 0; background: transparent; color: var(--lg-danger); cursor: pointer; padding: 0 0.5rem; }
    .barra { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; }
    .espacio { flex: 1; }
    .error { color: var(--lg-danger); margin: 0; font-size: 0.86rem; }
    .logo-card { margin-bottom: 1rem; }
    .logo-fila { display: flex; gap: 1.2rem; align-items: center; flex-wrap: wrap; }
    .vista { padding: 0.8rem 1rem; border-radius: 0.8rem; background: linear-gradient(135deg, #0b1b2b, #1e3a8a); }
    .logo-acciones { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; flex: 1; }
    .logo-acciones small { flex-basis: 100%; color: var(--lg-muted); font-size: 0.78rem; }
    .deshabilitado { opacity: 0.6; pointer-events: none; }
    .mt { margin-top: 0.8rem; }
  `,
})
export class Configuracion implements OnInit {
  private readonly empresasApi = inject(EmpresasService);
  protected readonly configSvc = inject(ConfigEmpresaService);
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly avisos = inject(MessageService);
  protected readonly empresa = inject(EmpresaActualService);
  private readonly trf = inject(TransferenciasApi);
  protected firmas = { firmas: 1, montoDosFirmas: 0 };

  /** Copias de trabajo (se guardan con "Guardar cambios"). */
  protected e: Pick<Empresa, 'razonSocial' | 'ruc' | 'nombreComercial' | 'direccion'> = { razonSocial: '', ruc: '', nombreComercial: '', direccion: '' };
  protected c: ConfigEmpresa = structuredClone(this.configSvc.config());
  private original: Empresa | null = null;

  private readonly empresaLista = signal(false);
  protected readonly listo = computed(() => this.empresaLista() && this.configSvc.cargada());
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly puedeEditar = this.empresa.esAdmin;
  private readonly prefijo = signal(this.c.cotPrefijo);
  protected readonly ejemplo = computed(() => `${this.prefijo() || 'COT-'}PROY${new Date().getFullYear()}00001`);

  constructor() {
    // Cuando llega la configuración guardada, el formulario la muestra
    effect(() => {
      const cfg = this.configSvc.config();
      untracked(() => {
        this.c = structuredClone(cfg);
        this.prefijo.set(cfg.cotPrefijo);
      });
    });
  }

  async ngOnInit() {
    if (this.empresa.puede('finanzas')) void this.trf.firmas().then((f) => (this.firmas = f), () => undefined);
    try {
      this.original = await this.empresasApi.actual();
      this.e = {
        razonSocial: this.original.razonSocial,
        ruc: this.original.ruc ?? '',
        nombreComercial: this.original.nombreComercial ?? '',
        direccion: this.original.direccion ?? '',
      };
    } finally {
      this.empresaLista.set(true);
    }
  }

  protected async guardarFirmas() {
    const f = this.firmas;
    if (f.firmas === 2 && !(f.montoDosFirmas >= 0)) return this.avisos.add({ severity: 'warn', summary: 'Revisa el monto', life: 4000 });
    this.guardando.set(true);
    try {
      await this.trf.guardarFirmas(f.firmas, f.firmas === 2 ? f.montoDosFirmas : 0);
      this.avisos.add({ severity: 'success', summary: 'Firmas guardadas', life: 3000 });
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo guardar', detail: mensajeError(e), life: 5000 });
    } finally {
      this.guardando.set(false);
    }
  }

  protected agregarCuenta() {
    this.c.cuentas = [...this.c.cuentas, { banco: '', moneda: 'PEN', numero: '', cci: '' } satisfies CuentaBancaria];
  }

  protected quitarCuenta(i: number) {
    this.c.cuentas = this.c.cuentas.filter((_, j) => j !== i);
  }

  private validar(): string | null {
    if (this.e.razonSocial.trim().length < 2) return 'Escribe la razón social.';
    if (this.e.ruc && !RUC.test(this.e.ruc.trim())) return 'El RUC tiene 11 dígitos y empieza con 10, 15, 17 o 20.';
    if (this.c.representanteDni && !/^\d{8}$/.test(this.c.representanteDni.trim())) return 'El DNI de quien firma tiene 8 dígitos.';
    if (!/^[A-Z0-9-]{1,8}$/.test(this.c.cotPrefijo)) return 'Prefijo: solo mayúsculas, números y guion (máximo 8).';
    for (const cu of this.c.cuentas) {
      if (cu.banco.trim().length < 2) return 'Indica el banco de cada cuenta.';
      if (!CUENTA.test(cu.numero.trim())) return `Revisa el número de cuenta de ${cu.banco || 'la cuenta'}.`;
      if (!CCI.test(cu.cci.trim())) return `El CCI de ${cu.banco || 'la cuenta'} debe tener 20 dígitos (con o sin guiones).`;
    }
    const det = this.c.cuentaDetraccion;
    if (det.numero.trim() && !CUENTA.test(det.numero.trim())) return 'Revisa el número de la cuenta de detracciones.';
    if (!CCI.test(det.cci.trim())) return 'El CCI de la cuenta de detracciones debe tener 20 dígitos.';
    return null;
  }

  protected async guardar() {
    const er = this.validar();
    this.error.set(er);
    if (er) return;
    this.guardando.set(true);
    try {
      const cambios = {
        razonSocial: this.e.razonSocial.trim(),
        ruc: this.e.ruc?.trim() || undefined,
        nombreComercial: this.e.nombreComercial?.trim() ?? '',
        direccion: this.e.direccion?.trim() ?? '',
      };
      await Promise.all([
        this.empresasApi.actualizar(cambios),
        this.configSvc.guardar({ ...this.c, cuentas: this.c.cuentas.map((x) => ({ ...x, banco: x.banco.trim(), numero: x.numero.trim(), cci: x.cci.trim() })) }),
      ]);
      // El nombre de la empresa sale en el menú: se refresca la lista
      if (this.original?.razonSocial !== cambios.razonSocial) await this.empresa.recargar();
      this.prefijo.set(this.c.cotPrefijo);
      this.avisos.add({ severity: 'success', summary: 'Configuración guardada', life: 3000 });
    } catch (e) {
      this.error.set(mensajeError(e) ?? 'No se pudo guardar. Revisa tu conexión.');
    } finally {
      this.guardando.set(false);
    }
  }

  // ── Logo ──────────────────────────────────────────────────────
  protected readonly subiendoLogo = signal(false);

  /** Achica el logo (máx. 900 × 300 px, conserva la transparencia), lo sube y lo fija para toda la empresa. */
  protected async subirLogo(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    const empresaId = this.empresa.id();
    if (!archivo || !empresaId) return;
    if (!/^image\/(png|jpeg|webp)$/.test(archivo.type)) return this.error.set('El logo debe ser PNG, JPG o WebP.');
    this.subiendoLogo.set(true);
    this.error.set(null);
    try {
      const blob = await logoEnPng(archivo);
      if (blob.size > 1_000_000) throw new Error('El logo pesa más de 1 MB: usa una imagen más pequeña.');
      const ruta = `${empresaId}/logo-${crypto.randomUUID()}.png`;
      const sb = await this.supabase.cliente();
      const { error } = await sb.storage.from('empresa-logos').upload(ruta, blob, { contentType: 'image/png', upsert: false });
      if (error) throw new Error('No se pudo subir el logo.');
      await this.configSvc.guardarLogo(ruta);
      this.avisos.add({ severity: 'success', summary: 'Logo actualizado', detail: 'Ya sale en el menú y en los documentos nuevos.', life: 3500 });
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : (mensajeError(e) ?? 'No se pudo subir el logo.'));
    } finally {
      this.subiendoLogo.set(false);
    }
  }

  protected async quitarLogo() {
    this.subiendoLogo.set(true);
    try {
      await this.configSvc.guardarLogo(null);
    } catch (e) {
      this.error.set(mensajeError(e) ?? 'No se pudo quitar el logo.');
    } finally {
      this.subiendoLogo.set(false);
    }
  }

  protected async salirDeTodo() {
    await this.auth.salirDeTodo();
    this.empresa.limpiar();
    void this.router.navigateByUrl('/login');
  }
}
