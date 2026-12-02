import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { map } from 'rxjs';
import { mensajeError } from '../../../../core/api/errores';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import type { CuentaFinanciera } from '../../../finanzas/models/finanzas.model';
import { FinanzasApi } from '../../../finanzas/services/finanzas-api.service';
import { dinero, hoy } from '../../../finanzas/utils/calculos';
import { DatosEmpresa } from '../../../servicios/services/datos-empresa.service';
import { ESTADOS, RendicionesApi, type Entrega, type NuevaEntrega } from '../../services/rendiciones-api.service';

/**
 * Viáticos y rendición de cuentas. Cada trabajador ve sus rendiciones; Finanzas y Contabilidad
 * ven las de todos, entregan el dinero, revisan y aprueban.
 */
@Component({
  selector: 'app-rendiciones',
  imports: [FormsModule, RouterLink, DialogModule],
  template: `
    <div class="lg">
      <header class="lg-hero">
        <div class="lg-hero__fila">
          <div>
            <div class="lg-hero__miga"><i class="pi pi-wallet"></i> Viáticos</div>
            <h1 class="lg-hero__titulo">Viáticos y rendición de cuentas</h1>
            <p class="lg-hero__sub">Dinero entregado para viajes y los gastos que cada trabajador rinde con su comprobante.</p>
          </div>
        </div>
        @if (gestor()) {
          <nav class="lg-nav" aria-label="Rendiciones">
            <a [class.activo]="vista() === 'revisar'" routerLink="/rendiciones/revision"><i class="pi pi-inbox"></i> Por revisar</a>
            <a [class.activo]="vista() === 'todas'" routerLink="/rendiciones/todas"><i class="pi pi-list"></i> Todas</a>
            <a [class.activo]="vista() === 'mias'" routerLink="/rendiciones"><i class="pi pi-user"></i> Las mías</a>
          </nav>
        }
      </header>

      <div class="lg-cuerpo">
        @let k = kpis();
        <section class="lg-kpis">
          <div class="lg-kpi" style="--c: #3b82f6"><span class="icono"><i class="pi pi-send"></i></span><small>Entregado</small><strong>{{ dineroTxt(k.entregado) }}</strong><span class="pie">{{ k.n }} rendiciones</span></div>
          <div class="lg-kpi" style="--c: #f59e0b"><span class="icono"><i class="pi pi-receipt"></i></span><small>Gastado y rendido</small><strong>{{ dineroTxt(k.gastado) }}</strong><span class="pie">Con comprobante o declaración</span></div>
          <div class="lg-kpi" style="--c: #10b981"><span class="icono"><i class="pi pi-inbox"></i></span><small>Por revisar</small><strong>{{ k.porRevisar }}</strong><span class="pie">Enviadas por los trabajadores</span></div>
          <div class="lg-kpi" style="--c: #ef4444"><span class="icono"><i class="pi pi-exclamation-circle"></i></span><small>Pendientes de liquidar</small><strong>{{ k.porLiquidar }}</strong><span class="pie">Aprobadas con saldo por cerrar</span></div>
        </section>

        <div class="lg-toolbar">
          <span class="espacio"></span>
          @if (empresa.puede('finanzas')) {
            <button type="button" class="lg-cta" (click)="abrirNueva()"><i class="pi pi-plus"></i> Entregar dinero a rendir</button>
          }
        </div>

        <section class="lg-card lg-scroll">
          @if (cargando()) {
            <div class="lg-vacio"><i class="pi pi-spin pi-spinner"></i></div>
          } @else {
            <table class="lg-tabla">
              <thead><tr><th>N.°</th><th>Trabajador</th><th>Motivo</th><th>Fechas</th><th class="num">Entregado</th><th class="num">Gastado</th><th class="num">Saldo</th><th>Estado</th></tr></thead>
              <tbody>
                @for (r of visibles(); track r.id) {
                  <tr class="clic" (click)="abrir(r)">
                    <td class="lg-mono">{{ r.numero }}</td>
                    <td>{{ nombre(r.trabajadorId) }}</td>
                    <td>{{ r.motivo }}<small class="sub">{{ r.destino }}</small></td>
                    <td><small>{{ fecha(r.desde) }} – {{ fecha(r.hasta) }}</small></td>
                    <td class="num lg-mono">{{ dineroTxt(r.entregado, r.moneda) }}</td>
                    <td class="num lg-mono">{{ dineroTxt(r.gastado, r.moneda) }}</td>
                    <td class="num lg-mono" [class.lg-neg]="r.saldo < 0">{{ dineroTxt(r.saldo, r.moneda) }}</td>
                    <td><span class="lg-chip" [class]="estados[r.estado].clase">{{ estados[r.estado].nombre }}</span></td>
                  </tr>
                } @empty {
                  <tr><td colspan="8" class="vacia">{{ vista() === 'revisar' ? 'No hay rendiciones por revisar.' : 'Aún no hay rendiciones.' }}</td></tr>
                }
              </tbody>
            </table>
          }
        </section>
        <p class="nota"><i class="pi pi-info-circle"></i> Los gastos de viaje son deducibles con su comprobante. Sin comprobante solo se aceptan con declaración jurada o planilla de movilidad, dentro de los límites de SUNAT.</p>
      </div>
    </div>

    <p-dialog header="Entregar dinero a rendir" [(visible)]="dialogo" [modal]="true" [style]="{ width: '40rem' }" [breakpoints]="{ '640px': '95vw' }">
      <form class="lg-form" (ngSubmit)="crear()">
        <div class="full"><label for="r-trab">Trabajador</label>
          <select id="r-trab" name="trab" [(ngModel)]="n.trabajadorId">
            <option value="">Elige quién viaja</option>
            @for (p of datos.activos(); track p.usuarioId) { <option [value]="p.usuarioId">{{ p.nombre }}</option> }
          </select>
        </div>
        <div><label for="r-dni">DNI del trabajador</label><input id="r-dni" name="dni" inputmode="numeric" maxlength="8" placeholder="Para la planilla de movilidad" [(ngModel)]="n.trabajadorDni" /></div>
        <div class="full"><label for="r-mot">Motivo</label><input id="r-mot" name="mot" maxlength="200" placeholder="Ej. Instalación de cámara en Pedregal" [(ngModel)]="n.motivo" /></div>
        <div><label for="r-des">Destino</label><input id="r-des" name="des" maxlength="120" placeholder="Ej. Arequipa" [(ngModel)]="n.destino" /></div>
        <div><label for="r-mon">Moneda</label><select id="r-mon" name="mon" [(ngModel)]="n.moneda"><option value="PEN">Soles</option><option value="USD">Dólares</option></select></div>
        <div><label for="r-d">Desde</label><input id="r-d" name="d" type="date" [(ngModel)]="n.desde" /></div>
        <div><label for="r-h">Hasta</label><input id="r-h" name="h" type="date" [(ngModel)]="n.hasta" /></div>
        <div><label for="r-m">Monto que se entrega</label><input id="r-m" name="m" type="number" min="0" step="0.01" [(ngModel)]="n.monto" /></div>
        @if (n.moneda === 'USD') {
          <div><label for="r-tc">Tipo de cambio</label><input id="r-tc" name="tc" type="number" min="0" step="0.001" [(ngModel)]="n.tipoCambio" /></div>
        }
        @if (n.monto > 0) {
          <div class="full"><label for="r-cta">Sale de</label>
            <select id="r-cta" name="cta" [(ngModel)]="n.cuentaId">
              <option value="">Elige la caja o banco</option>
              @for (c of cuentasMoneda(); track c.id) { <option [value]="c.id">{{ c.nombre }} · saldo {{ dineroTxt(c.saldo, c.moneda) }}</option> }
            </select>
          </div>
          <div><label for="r-med">Medio</label>
            <select id="r-med" name="med" [(ngModel)]="n.medio"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="yape_plin">Yape / Plin</option></select>
          </div>
        }
        <p class="full ayuda">Se registra en Caja como egreso y en Contabilidad como <b>1413 Entregas a rendir cuenta</b>. Con monto 0, el trabajador pone el dinero y se le reembolsa al liquidar.</p>
        @if (error(); as e) { <p class="full error"><i class="pi pi-exclamation-circle"></i> {{ e }}</p> }
        <div class="full lg-pie-dialogo">
          <button type="button" class="lg-cta lg-cta--suave" (click)="dialogo = false">Cancelar</button>
          <button type="submit" class="lg-cta" [disabled]="guardando()"><i class="pi pi-check"></i> Entregar</button>
        </div>
      </form>
    </p-dialog>
  `,
  styles: `
    .espacio { flex: 1; }
    .clic { cursor: pointer; }
    .clic:hover td { background: var(--lg-soft); }
    .sub { display: block; font-size: 0.74rem; color: var(--lg-muted); }
    .vacia { text-align: center; color: var(--lg-muted); padding: 1.5rem; }
    .nota { display: flex; gap: 0.5rem; font-size: 0.82rem; color: var(--lg-muted); margin-top: 1rem; }
    .lg-form input, .lg-form select { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .ayuda { font-size: 0.8rem; color: var(--lg-muted); margin: 0; }
    .error { color: var(--lg-danger); margin: 0; font-size: 0.86rem; }
  `,
})
export class Rendiciones {
  private readonly api = inject(RendicionesApi);
  private readonly finanzas = inject(FinanzasApi);
  private readonly router = inject(Router);
  private readonly avisos = inject(MessageService);
  protected readonly datos = inject(DatosEmpresa);
  protected readonly empresa = inject(EmpresaActualService);
  protected readonly estados = ESTADOS;

  protected readonly vista = toSignal(inject(ActivatedRoute).data.pipe(map((d) => (d['vista'] as 'mias' | 'todas' | 'revisar') ?? 'mias')), { initialValue: 'mias' as const });
  protected readonly gestor = computed(() => {
    this.empresa.actual();
    return this.empresa.puede('finanzas') || this.empresa.puede('contabilidad');
  });
  protected readonly lista = signal<Entrega[]>([]);
  protected readonly cargando = signal(true);
  protected readonly visibles = computed(() => (this.vista() === 'revisar' ? this.lista().filter((r) => r.estado === 'enviada') : this.lista()));
  protected readonly kpis = computed(() => {
    const l = this.lista().filter((r) => r.moneda === 'PEN');
    return {
      n: this.lista().length,
      entregado: l.reduce((s, r) => s + r.entregado, 0),
      gastado: l.reduce((s, r) => s + r.gastado, 0),
      porRevisar: this.lista().filter((r) => r.estado === 'enviada').length,
      porLiquidar: this.lista().filter((r) => r.estado === 'aprobada').length,
    };
  });

  // Nueva entrega
  protected dialogo = false;
  protected n: NuevaEntrega = this.vacia();
  protected readonly cuentas = signal<CuentaFinanciera[]>([]);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const v = this.vista();
      this.empresa.id();
      untracked(() => void this.cargar(v === 'mias' ? 'mias' : 'todas'));
    });
  }

  private async cargar(v: 'mias' | 'todas') {
    this.cargando.set(true);
    this.lista.set(await this.api.listar(v).catch(() => []));
    this.cargando.set(false);
  }

  private vacia(): NuevaEntrega {
    return { trabajadorId: '', trabajadorDni: '', motivo: '', destino: '', desde: hoy(), hasta: hoy(), moneda: 'PEN', monto: 0, cuentaId: '', medio: 'efectivo' };
  }

  protected cuentasMoneda() {
    return this.cuentas().filter((c) => c.activa && c.moneda === this.n.moneda && c.tipo !== 'detracciones');
  }

  protected async abrirNueva() {
    this.n = this.vacia();
    this.error.set(null);
    this.dialogo = true;
    this.cuentas.set(await this.finanzas.cuentas().catch(() => []));
  }

  protected async crear() {
    const n = this.n;
    if (!n.trabajadorId || n.motivo.trim().length < 3) return this.error.set('Elige el trabajador y escribe el motivo.');
    if (n.hasta < n.desde) return this.error.set('La fecha final es anterior a la inicial.');
    if (n.monto > 0 && !n.cuentaId) return this.error.set('Elige de qué caja o banco sale el dinero.');
    if (n.moneda === 'USD' && !(n.tipoCambio && n.tipoCambio > 0)) return this.error.set('Indica el tipo de cambio.');
    if (n.trabajadorDni && !/^\d{8}$/.test(n.trabajadorDni.trim())) return this.error.set('El DNI tiene 8 dígitos.');
    this.guardando.set(true);
    this.error.set(null);
    try {
      const r = await this.api.crear({ ...n, cuentaId: n.cuentaId || undefined, fecha: n.desde, tipoCambio: n.moneda === 'USD' ? n.tipoCambio : undefined });
      this.dialogo = false;
      this.avisos.add({ severity: 'success', summary: 'Entrega registrada', detail: 'Ya salió de Caja y el trabajador puede rendir sus gastos.', life: 4000 });
      void this.router.navigate(['/rendiciones', r.id]);
    } catch (e) {
      this.error.set(mensajeError(e) ?? 'No se pudo registrar.');
    } finally {
      this.guardando.set(false);
    }
  }

  protected abrir(r: Entrega) {
    void this.router.navigate(['/rendiciones', r.id]);
  }

  protected nombre(id: string) {
    return this.datos.persona(id)?.nombre ?? (id === this.datos.yo().id ? this.datos.yo().nombre : '—');
  }
  protected dineroTxt(n: number, moneda: 'PEN' | 'USD' = 'PEN') {
    return dinero(n, moneda);
  }
  protected fecha(f: string) {
    return f.split('-').reverse().join('/');
  }
}
