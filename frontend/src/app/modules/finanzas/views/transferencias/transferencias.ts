import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { mensajeError } from '../../../../core/api/errores';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { AuthService } from '../../../../core/auth/services/auth.service';
import type { CuentaFinanciera, Pendiente } from '../../models/finanzas.model';
import { FinanzasApi } from '../../services/finanzas-api.service';
import {
  ESTADOS_TRF,
  TIPOS,
  TransferenciasApi,
  type Destinatario,
  type EstadoTransferencia,
  type NuevaTransferencia,
  type TipoTransferencia,
  type Transferencia,
} from '../../services/transferencias-api.service';
import { dinero, hoy } from '../../utils/calculos';

type Filtro = 'pendiente' | 'aprobada' | 'ejecutada' | 'rechazada' | 'todas';

/**
 * Transferencias con aprobación por firmas: Finanzas solicita, el dueño o un administrador
 * autorizan y, ejecutada en el banco, se registra con su número de operación (Caja + asiento).
 */
@Component({
  selector: 'app-transferencias',
  imports: [FormsModule, DialogModule, DatePipe],
  template: `
    <div class="lg-toolbar">
      <div class="lg-seg" role="group" aria-label="Estado">
        @for (f of filtros; track f.valor) {
          <button type="button" [class.on]="filtro() === f.valor" (click)="filtro.set(f.valor)">{{ f.nombre }} @if (f.valor !== 'todas' && conteo()[f.valor]) {<span class="cuenta">{{ conteo()[f.valor] }}</span>}</button>
        }
      </div>
      <span class="espacio"></span>
      <button type="button" class="lg-cta lg-cta--suave" (click)="exportarLista()" [disabled]="!visibles().length"><i class="pi pi-file-excel"></i> Exportar</button>
      <button type="button" class="lg-cta" (click)="abrirNueva()"><i class="pi pi-plus"></i> Nueva transferencia</button>
    </div>

    <section class="lg-card lg-scroll">
      <table class="lg-tabla">
        <thead><tr><th>N.°</th><th>Tipo</th><th>Cuenta de cargo</th><th>Abono</th><th>Concepto</th><th class="num">Importe</th><th>Firmas</th><th>Estado</th></tr></thead>
        <tbody>
          @for (t of visibles(); track t.id) {
            <tr class="clic" (click)="elegida.set(t)">
              <td class="lg-mono">{{ t.numero }}</td>
              <td>{{ tipos[t.tipo] }}</td>
              <td>{{ cuenta(t.cuentaOrigenId)?.nombre }}</td>
              <td>{{ abono(t) }}</td>
              <td>{{ t.concepto }}</td>
              <td class="num lg-mono">{{ din(t.monto, t.moneda) }}</td>
              <td>{{ t.firmas.length }}/{{ t.firmasRequeridas }}</td>
              <td><span class="lg-chip" [class]="estados[t.estado].clase">{{ estados[t.estado].nombre }}</span></td>
            </tr>
          } @empty {
            <tr><td colspan="8" class="vacia">Sin transferencias en esta lista.</td></tr>
          }
        </tbody>
      </table>
    </section>

    <!-- Detalle de la operación -->
    <p-dialog [header]="elegida()?.numero ?? ''" [visible]="!!elegida()" (visibleChange)="!$event && elegida.set(null)" [modal]="true" [style]="{ width: '46rem' }" [breakpoints]="{ '720px': '96vw' }">
      @if (elegida(); as t) {
        <div class="operacion">
          <div class="importe"><span>Importe a cargar</span><b>{{ din(t.monto, t.moneda) }}</b></div>
          <div class="cuentas">
            <div><small>Cuenta de cargo</small><b>{{ cuenta(t.cuentaOrigenId)?.numero || cuenta(t.cuentaOrigenId)?.nombre }}</b><span>{{ empresa.actual()?.razonSocial }} · {{ cuenta(t.cuentaOrigenId)?.banco }}</span></div>
            <div><small>Cuenta de abono</small><b>{{ cuentaAbono(t) }}</b><span>{{ titularAbono(t) }}</span></div>
          </div>
          <dl>
            <dt>Operación</dt><dd>{{ tipos[t.tipo] }}</dd>
            <dt>Concepto</dt><dd>{{ t.concepto }}</dd>
            @if (t.comprobanteId) { <dt>Paga la factura</dt><dd>{{ factura(t.comprobanteId) }}</dd> }
            @if (t.contrapartida) { <dt>Cuenta contable</dt><dd>{{ t.contrapartida }}</dd> }
            <dt>Comisión del banco</dt><dd>{{ din(t.comision, t.moneda) }}</dd>
            <dt>Solicitado por</dt><dd>{{ t.solicitadoNombre }} · {{ t.creadoEn | date: 'dd/MM/yyyy HH:mm' }}</dd>
            @for (f of t.firmas; track f.usuarioId; let i = $index) {
              <dt>{{ i + 1 }}.ª firma</dt><dd>{{ f.nombre }} · {{ f.fecha | date: 'dd/MM/yyyy HH:mm' }}</dd>
            }
            @if (t.estado === 'ejecutada') { <dt>N.° de operación</dt><dd>{{ t.referenciaBanco }} · {{ fecha(t.fechaEjecucion) }}</dd> }
            @if (t.estado === 'rechazada') { <dt>Motivo del rechazo</dt><dd>{{ t.motivoRechazo }}</dd> }
          </dl>
          @if (t.estado === 'pendiente') {
            <p class="aviso"><i class="pi pi-exclamation-triangle"></i> Requiere {{ t.firmasRequeridas - t.firmas.length === 1 ? 'una firma más' : (t.firmasRequeridas - t.firmas.length) + ' firmas más' }} de un usuario autorizado.</p>
          }
          @if (t.estado === 'aprobada') {
            <p class="aviso ok"><i class="pi pi-check-circle"></i> Autorizada. Ejecútala en el banco y registra el número de operación.</p>
          }
        </div>
        <div class="acciones">
          <button type="button" class="lg-cta lg-cta--suave" (click)="constancia(t, 'pdf')"><i class="pi pi-file-pdf"></i> PDF</button>
          <button type="button" class="lg-cta lg-cta--suave" (click)="constancia(t, 'excel')"><i class="pi pi-file-excel"></i> Excel</button>
          <span class="espacio"></span>
          @if (firmante() && (t.estado === 'pendiente' || t.estado === 'aprobada')) {
            <input class="motivo" [(ngModel)]="motivo" maxlength="300" placeholder="Motivo del rechazo" aria-label="Motivo del rechazo" />
            <button type="button" class="lg-cta lg-cta--suave" (click)="rechazar(t)" [disabled]="ocupado()">Rechazar</button>
          }
          @if (firmante() && t.estado === 'pendiente' && !yaFirmo(t)) {
            <button type="button" class="lg-cta" (click)="firmar(t)" [disabled]="ocupado()"><i class="pi pi-verified"></i> Autorizar</button>
          }
        </div>
        @if (t.estado === 'aprobada') {
          <form class="ejecutar" (ngSubmit)="ejecutar(t)">
            <input name="ref" maxlength="40" placeholder="N.° de operación del banco" [(ngModel)]="ej.referencia" />
            <input name="fec" type="date" [max]="hoy" [(ngModel)]="ej.fecha" />
            @if (t.moneda === 'USD') { <input name="tc" type="number" min="0" step="0.001" placeholder="Tipo de cambio" [(ngModel)]="ej.tipoCambio" /> }
            <button type="submit" class="lg-cta" [disabled]="ocupado()"><i class="pi pi-check"></i> Registrar ejecución</button>
          </form>
        }
      }
    </p-dialog>

    <!-- Nueva transferencia -->
    <p-dialog header="Nueva transferencia" [(visible)]="dialogo" [modal]="true" [style]="{ width: '44rem' }" [breakpoints]="{ '720px': '96vw' }">
      <div class="lg-seg tipos" role="group" aria-label="Tipo de transferencia">
        @for (k of tiposLista; track k) {
          <button type="button" [class.on]="n.tipo === k" (click)="cambiarTipo(k)">{{ tipos[k] }}</button>
        }
      </div>
      <form class="lg-form" (ngSubmit)="solicitar()">
        <div class="full"><label for="t-or">Cuenta de cargo</label>
          <select id="t-or" name="or" [(ngModel)]="n.cuentaOrigenId">
            <option value="">Elige la cuenta</option>
            @for (c of cuentasCargo(); track c.id) { <option [value]="c.id">{{ c.nombre }} · {{ c.numero || c.banco }} · saldo {{ din(c.saldo, c.moneda) }}</option> }
          </select>
        </div>
        @if (n.tipo === 'propia') {
          <div class="full"><label for="t-de">Cuenta de abono</label>
            <select id="t-de" name="de" [(ngModel)]="n.cuentaDestinoId">
              <option value="">Elige la cuenta propia</option>
              @for (c of cuentasAbono(); track c.id) { <option [value]="c.id">{{ c.nombre }} · {{ c.numero || c.banco }}</option> }
            </select>
          </div>
        } @else {
          <div class="full"><label for="t-fr">Destinatario frecuente</label>
            <select id="t-fr" name="fr" [ngModel]="frecuenteId" (ngModelChange)="usarFrecuente($event)">
              <option value="">Nuevo destinatario</option>
              @for (d of frecuentes(); track d.id) { <option [value]="d.id">{{ d.nombre }} · {{ d.banco }} {{ d.numero || d.cci }}</option> }
            </select>
          </div>
          <div><label for="t-nom">Beneficiario</label><input id="t-nom" name="nom" maxlength="150" [(ngModel)]="d.nombre" /></div>
          <div><label for="t-doc">RUC / DNI</label><input id="t-doc" name="doc" maxlength="15" [(ngModel)]="d.documento" /></div>
          <div><label for="t-ban">Banco</label><input id="t-ban" name="ban" maxlength="60" [(ngModel)]="d.banco" /></div>
          @if (n.tipo === 'terceros' || n.tipo === 'exterior') {
            <div><label for="t-num">N.° de cuenta</label><input id="t-num" name="num" maxlength="32" [(ngModel)]="d.numero" /></div>
          }
          @if (n.tipo === 'interbancaria') {
            <div><label for="t-cci">CCI (20 dígitos)</label><input id="t-cci" name="cci" maxlength="26" [(ngModel)]="d.cci" /></div>
          }
          @if (n.tipo === 'exterior') {
            <div><label for="t-sw">Código SWIFT</label><input id="t-sw" name="sw" maxlength="11" [(ngModel)]="d.swift" /></div>
          }
          <div class="full"><label class="check"><input type="checkbox" name="gf" [(ngModel)]="guardarFrecuente" /> Guardar como destinatario frecuente</label></div>
          <div class="full"><label for="t-fac">Paga la factura de compra (opcional)</label>
            <select id="t-fac" name="fac" [(ngModel)]="n.comprobanteId">
              <option value="">No, es otro pago</option>
              @for (p of pendientesMoneda(); track p.id) { <option [value]="p.id">{{ p.terceroNombre }} · {{ p.serie }}-{{ p.numero }} · pendiente {{ din(p.pendiente, p.moneda) }}</option> }
            </select>
          </div>
          @if (!n.comprobanteId) {
            <div><label for="t-cc">Cuenta contable</label><input id="t-cc" name="cc" inputmode="numeric" maxlength="8" placeholder="4699" [(ngModel)]="n.contrapartida" /></div>
          }
        }
        <div><label for="t-mon">Importe</label><input id="t-mon" name="mon" type="number" min="0" step="0.01" [(ngModel)]="n.monto" /></div>
        <div><label for="t-com">Comisión del banco</label><input id="t-com" name="com" type="number" min="0" step="0.01" [(ngModel)]="n.comision" /></div>
        <div class="full"><label for="t-con">Concepto</label><input id="t-con" name="con" maxlength="200" [(ngModel)]="n.concepto" /></div>
        @if (error(); as e) { <p class="full error"><i class="pi pi-exclamation-circle"></i> {{ e }}</p> }
        <div class="full lg-pie-dialogo">
          <button type="button" class="lg-cta lg-cta--suave" (click)="dialogo = false">Cancelar</button>
          <button type="submit" class="lg-cta" [disabled]="ocupado()"><i class="pi pi-send"></i> Solicitar</button>
        </div>
      </form>
    </p-dialog>
  `,
  styles: `
    .espacio { flex: 1; }
    .clic { cursor: pointer; }
    .clic:hover td { background: var(--lg-soft); }
    .vacia { text-align: center; color: var(--lg-muted); padding: 1.5rem; }
    .cuenta { margin-left: 0.35rem; padding: 0 0.4rem; border-radius: 999px; background: var(--lg-danger); color: #fff; font-size: 0.72rem; }
    .operacion { border: 1px solid #93c5fd; border-radius: 0.6rem; padding: 1rem 1.2rem; }
    .importe { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 0.8rem; border-bottom: 1px solid var(--lg-line); }
    .importe span { font-size: 1.15rem; color: #0284c7; font-weight: 600; }
    .importe b { font-size: 1.5rem; }
    .cuentas { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; padding: 0.8rem 0; border-bottom: 1px solid var(--lg-line); }
    .cuentas div { display: grid; gap: 0.15rem; }
    .cuentas small { color: var(--lg-muted); }
    .cuentas b { color: #0369a1; font-family: ui-monospace, monospace; }
    .cuentas span { font-size: 0.85rem; }
    dl { display: grid; grid-template-columns: 11rem 1fr; gap: 0.35rem 1rem; margin: 0.8rem 0 0; font-size: 0.88rem; }
    dt { color: var(--lg-muted); }
    dd { margin: 0; }
    .aviso { display: flex; gap: 0.5rem; margin: 0.9rem 0 0; padding: 0.6rem 0.8rem; border-radius: 0.5rem; background: #fefce8; border: 1px solid #fde68a; font-size: 0.85rem; }
    .aviso.ok { background: #ecfdf5; border-color: #a7f3d0; }
    .acciones, .ejecutar { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; margin-top: 1rem; }
    .motivo, .ejecutar input { padding: 0.5rem; border: 1px solid var(--lg-line); border-radius: 0.5rem; font: inherit; }
    .motivo { flex: 1; min-width: 10rem; }
    .tipos { margin-bottom: 0.8rem; }
    .lg-form input, .lg-form select { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .check { display: flex; gap: 0.5rem; align-items: center; }
    .check input { width: auto !important; }
    .error { color: var(--lg-danger); margin: 0; font-size: 0.86rem; }
    @media (max-width: 640px) { .cuentas { grid-template-columns: 1fr; } dl { grid-template-columns: 1fr; } }
  `,
})
export class Transferencias implements OnInit {
  private readonly api = inject(TransferenciasApi);
  private readonly finanzas = inject(FinanzasApi);
  private readonly avisos = inject(MessageService);
  private readonly auth = inject(AuthService);
  protected readonly empresa = inject(EmpresaActualService);

  protected readonly tipos = TIPOS;
  protected readonly tiposLista = Object.keys(TIPOS) as TipoTransferencia[];
  protected readonly estados = ESTADOS_TRF;
  protected readonly hoy = hoy();
  protected readonly filtros: { valor: Filtro; nombre: string }[] = [
    { valor: 'pendiente', nombre: 'Por autorizar' },
    { valor: 'aprobada', nombre: 'Por ejecutar' },
    { valor: 'ejecutada', nombre: 'Ejecutadas' },
    { valor: 'rechazada', nombre: 'Rechazadas' },
    { valor: 'todas', nombre: 'Todas' },
  ];

  protected readonly lista = signal<Transferencia[]>([]);
  protected readonly cuentas = signal<CuentaFinanciera[]>([]);
  protected readonly pendientes = signal<Pendiente[]>([]);
  protected readonly frecuentes = signal<Destinatario[]>([]);
  protected readonly filtro = signal<Filtro>('pendiente');
  protected readonly elegida = signal<Transferencia | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly firmante = computed(() => this.empresa.esAdmin());

  protected readonly visibles = computed(() => (this.filtro() === 'todas' ? this.lista() : this.lista().filter((t) => t.estado === this.filtro())));
  protected readonly conteo = computed(() => {
    const c: Partial<Record<EstadoTransferencia, number>> = {};
    for (const t of this.lista()) c[t.estado] = (c[t.estado] ?? 0) + 1;
    return c;
  });

  // Formularios
  protected dialogo = false;
  protected n: NuevaTransferencia = this.vacia();
  protected d: Destinatario = this.destinatarioVacio();
  protected frecuenteId = '';
  protected guardarFrecuente = false;
  protected motivo = '';
  protected ej = { referencia: '', fecha: hoy(), tipoCambio: null as number | null };

  async ngOnInit() {
    await this.cargar();
  }

  private async cargar() {
    const [l, c] = await Promise.all([this.api.listar().catch(() => []), this.finanzas.cuentas().catch(() => [])]);
    this.lista.set(l);
    this.cuentas.set(c);
    const sel = this.elegida();
    if (sel) this.elegida.set(l.find((t) => t.id === sel.id) ?? null);
  }

  private vacia(): NuevaTransferencia {
    return { tipo: 'terceros', cuentaOrigenId: '', cuentaDestinoId: '', monto: 0, comision: 0, comprobanteId: '', contrapartida: '4699', concepto: '' };
  }
  private destinatarioVacio(): Destinatario {
    return { nombre: '', documento: '', banco: '', numero: '', cci: '', swift: '', moneda: 'PEN' };
  }

  protected cuenta(id: string | null) {
    return this.cuentas().find((c) => c.id === id);
  }
  protected cuentasCargo() {
    return this.cuentas().filter((c) => c.activa && c.tipo !== 'detracciones');
  }
  protected cuentasAbono() {
    const o = this.cuenta(this.n.cuentaOrigenId);
    return this.cuentasCargo().filter((c) => c.id !== o?.id && (!o || c.moneda === o.moneda));
  }
  protected pendientesMoneda() {
    const o = this.cuenta(this.n.cuentaOrigenId);
    return this.pendientes().filter((p) => p.tipoDoc !== '07' && (!o || p.moneda === o.moneda));
  }
  protected abono(t: Transferencia) {
    return t.tipo === 'propia' ? (this.cuenta(t.cuentaDestinoId)?.nombre ?? '') : (t.destinatario.nombre ?? '');
  }
  protected cuentaAbono(t: Transferencia) {
    if (t.tipo === 'propia') return this.cuenta(t.cuentaDestinoId)?.numero || this.cuenta(t.cuentaDestinoId)?.nombre || '';
    return t.destinatario.cci || t.destinatario.numero || '';
  }
  protected titularAbono(t: Transferencia) {
    if (t.tipo === 'propia') return `${this.empresa.actual()?.razonSocial ?? ''} · ${this.cuenta(t.cuentaDestinoId)?.banco ?? ''}`;
    return `${t.destinatario.nombre ?? ''} · ${t.destinatario.banco ?? ''}`;
  }
  protected factura(id: string) {
    const p = this.pendientes().find((x) => x.id === id);
    return p ? `${p.serie}-${p.numero} · ${p.terceroNombre}` : 'Factura de compra';
  }
  protected yaFirmo(t: Transferencia) {
    return t.firmas.some((f) => f.usuarioId === this.auth.usuario()?.id);
  }

  protected async abrirNueva() {
    this.n = this.vacia();
    this.d = this.destinatarioVacio();
    this.frecuenteId = '';
    this.guardarFrecuente = false;
    this.error.set(null);
    this.dialogo = true;
    const [f, p] = await Promise.all([this.api.destinatarios().catch(() => []), this.finanzas.pendientes('compra').catch(() => [])]);
    this.frecuentes.set(f.filter((x) => x.activo !== false));
    this.pendientes.set(p);
  }

  protected cambiarTipo(t: TipoTransferencia) {
    this.n.tipo = t;
    this.error.set(null);
  }

  protected usarFrecuente(id: string) {
    this.frecuenteId = id;
    const f = this.frecuentes().find((x) => x.id === id);
    this.d = f ? { ...f } : this.destinatarioVacio();
    this.guardarFrecuente = false;
  }

  protected async solicitar() {
    const n = this.n;
    const o = this.cuenta(n.cuentaOrigenId);
    if (!o) return this.error.set('Elige la cuenta de cargo.');
    if (!(n.monto > 0)) return this.error.set('Indica el importe.');
    if (n.monto > o.saldo) return this.error.set(`Saldo insuficiente en ${o.nombre}.`);
    if (n.concepto.trim().length < 3) return this.error.set('Escribe el concepto.');
    if (n.tipo === 'propia' && !n.cuentaDestinoId) return this.error.set('Elige la cuenta de abono.');
    if (n.tipo !== 'propia') {
      if (this.d.nombre.trim().length < 2 || this.d.banco.trim().length < 2) return this.error.set('Indica el beneficiario y su banco.');
      if (n.tipo === 'interbancaria' && (this.d.cci ?? '').replace(/[^0-9]/g, '').length !== 20) return this.error.set('El CCI tiene 20 dígitos.');
      if ((n.tipo === 'terceros' || n.tipo === 'exterior') && !(this.d.numero ?? '').trim()) return this.error.set('Indica el número de cuenta.');
      if (n.tipo === 'exterior' && !/^[A-Za-z0-9]{8,11}$/.test(this.d.swift ?? '')) return this.error.set('Indica el código SWIFT (8 a 11 caracteres).');
    }
    this.ocupado.set(true);
    this.error.set(null);
    try {
      if (n.tipo !== 'propia' && this.guardarFrecuente) await this.api.guardarDestinatario({ ...this.d, moneda: o.moneda });
      await this.api.solicitar({
        tipo: n.tipo,
        cuentaOrigenId: n.cuentaOrigenId,
        cuentaDestinoId: n.tipo === 'propia' ? n.cuentaDestinoId : undefined,
        destinatario: n.tipo === 'propia' ? undefined : { ...this.d, id: undefined, activo: undefined, moneda: o.moneda },
        monto: n.monto,
        comision: n.comision || 0,
        comprobanteId: n.tipo === 'propia' ? undefined : n.comprobanteId || undefined,
        contrapartida: n.tipo === 'propia' || n.comprobanteId ? undefined : n.contrapartida,
        concepto: n.concepto.trim(),
      });
      this.dialogo = false;
      this.aviso('success', 'Transferencia solicitada', 'Queda por autorizar hasta completar las firmas.');
      await this.cargar();
    } catch (e) {
      this.error.set(mensajeError(e) ?? 'No se pudo solicitar.');
    } finally {
      this.ocupado.set(false);
    }
  }

  protected firmar(t: Transferencia) {
    void this.accion(async () => {
      const r = await this.api.firmar(t.id);
      this.aviso('success', r.estado === 'aprobada' ? 'Transferencia autorizada' : 'Firma registrada', r.estado === 'aprobada' ? 'Ya se puede ejecutar en el banco.' : 'Falta la firma de otro autorizado.');
    });
  }

  protected rechazar(t: Transferencia) {
    if (this.motivo.trim().length < 3) return this.aviso('warn', 'Escribe el motivo', 'Se guarda con la solicitud.');
    void this.accion(async () => {
      await this.api.rechazar(t.id, this.motivo.trim());
      this.motivo = '';
      this.aviso('success', 'Transferencia rechazada', '');
    });
  }

  protected ejecutar(t: Transferencia) {
    if (!this.ej.referencia.trim()) return this.aviso('warn', 'Falta el número de operación', 'Cópialo de la constancia del banco.');
    if (t.moneda === 'USD' && !(this.ej.tipoCambio && this.ej.tipoCambio > 0)) return this.aviso('warn', 'Falta el tipo de cambio', 'Se usa para el asiento en soles.');
    void this.accion(async () => {
      await this.api.ejecutar(t.id, { referencia: this.ej.referencia.trim(), fecha: this.ej.fecha, tipoCambio: this.ej.tipoCambio ?? undefined });
      this.ej = { referencia: '', fecha: hoy(), tipoCambio: null };
      this.aviso('success', 'Transferencia ejecutada', 'Registrada en Caja y en el Libro Diario.');
    });
  }

  protected async constancia(t: Transferencia, tipo: 'pdf' | 'excel') {
    const docs = await import('../../services/transferencia-docs');
    const datos = {
      t,
      empresa: this.empresa.actual()?.razonSocial ?? '',
      origen: this.cuenta(t.cuentaOrigenId),
      destinoPropio: this.cuenta(t.cuentaDestinoId),
      factura: t.comprobanteId ? this.factura(t.comprobanteId) : '',
    };
    await (tipo === 'pdf' ? docs.pdfTransferencia(datos) : docs.excelTransferencias([datos], `${t.numero}.xlsx`));
  }

  protected async exportarLista() {
    const docs = await import('../../services/transferencia-docs');
    await docs.excelTransferencias(
      this.visibles().map((t) => ({ t, empresa: this.empresa.actual()?.razonSocial ?? '', origen: this.cuenta(t.cuentaOrigenId), destinoPropio: this.cuenta(t.cuentaDestinoId), factura: '' })),
      `Transferencias ${hoy()}.xlsx`,
    );
  }

  private async accion(fn: () => Promise<void>) {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    try {
      await fn();
      await this.cargar();
    } catch (e) {
      this.aviso('error', 'No se pudo completar', mensajeError(e) ?? 'Revisa tu conexión.');
    } finally {
      this.ocupado.set(false);
    }
  }

  private aviso(severity: 'success' | 'warn' | 'error', summary: string, detail: string) {
    this.avisos.add({ severity, summary, detail, life: 4500 });
  }

  protected din(n: number, moneda: 'PEN' | 'USD' = 'PEN') {
    return dinero(n, moneda);
  }
  protected fecha(f: string | null) {
    return f ? f.split('-').reverse().join('/') : '';
  }
}
