import { DatePipe, LowerCasePipe } from '@angular/common';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { mensajeError } from '../../../../core/api/errores';
import { textoTc, TipoCambioService } from '../../../../core/api/services/tipo-cambio.service';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { EmpresasService } from '../../../empresas/services/empresas.service';
import { GuiasApi, type EstadoConexion } from '../../../logistica/services/guias-api.service';
import { CUENTAS_VENTA } from '../../data/finanzas';
import {
  AFECTACIONES,
  CpeApi,
  DETRACCIONES_CPE,
  DOC_CLIENTE,
  ESTADOS_CPE,
  MOTIVOS_NC,
  MOTIVOS_ND,
  numeroCpe,
  TIPOS_CPE,
  UNIDADES_CPE,
  type Cpe,
  type DatosCpe,
  type EstadoCpe,
  type TipoCpe,
} from '../../services/cpe-api.service';
import { FinanzasStore } from '../../services/finanzas-store.service';
import { netoACobrar, repartirCuotas, totales, valorDesdePrecio, type Afectacion, type Totales } from '../../utils/cpe';

type FiltroTipo = 'todos' | '01' | '03' | 'notas';
type FiltroEstado = 'todos' | 'borrador' | 'vigentes' | 'problemas' | 'anulada';

interface Fila {
  descripcion: string;
  codigo: string;
  unidad: string;
  cantidad: number;
  /** Precio con IGV o valor sin IGV, según `conIgv`. */
  precio: number;
  afectacion: Afectacion;
}

const hoyLima = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const sumarDias = (iso: string, d: number) => new Date(new Date(iso + 'T12:00:00Z').getTime() + d * 86400_000).toISOString().slice(0, 10);
const fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Facturación electrónica: factura, boleta, nota de crédito y nota de débito. Se firman con el
 * certificado de la empresa y se envían directo a SUNAT; al ser aceptadas quedan registradas en Ventas
 * (asiento y cuenta por cobrar). La baja se comunica a SUNAT hasta 7 días después de la emisión.
 */
@Component({
  selector: 'app-facturacion',
  imports: [FormsModule, DialogModule, DatePipe, LowerCasePipe, RouterLink],
  templateUrl: './facturacion.html',
  styles: `
    .aviso { display: flex; gap: 0.6rem; align-items: flex-start; margin-bottom: 1rem; padding: 0.7rem 0.9rem; border-radius: 0.6rem; background: #fefce8; border: 1px solid #fde68a; font-size: 0.88rem; }
    .aviso a { font-weight: 600; }
    .buscar { flex: 1; min-width: 12rem; max-width: 22rem; padding: 0.5rem 0.7rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; }
    .estado-filtro { padding: 0.5rem 0.6rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .espacio { flex: 1; }
    .clic { cursor: pointer; }
    .clic:hover td { background: var(--lg-soft); }
    .corta { max-width: 18rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tipo { font-size: 0.78rem; color: var(--lg-muted); }
    .vacia { text-align: center; color: var(--lg-muted); padding: 1.5rem; }
    .ok { color: #059669; }
    .mal { color: var(--lg-danger); }
    .estado-linea { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; color: var(--lg-muted); }
    .sunat { margin: 0.8rem 0 0; padding: 0.6rem 0.8rem; border-radius: 0.5rem; background: #f1f5f9; font-size: 0.86rem; white-space: pre-line; }
    .sunat.ok { background: #ecfdf5; color: inherit; }
    .sunat.mal { background: #fef2f2; color: #991b1b; }
    .enlace { border: 0; background: none; padding: 0; margin-right: 0.6rem; color: var(--lg-accent, #2563eb); font: inherit; font-weight: 600; cursor: pointer; text-decoration: underline; }
    dl { display: grid; grid-template-columns: 10rem 1fr; gap: 0.35rem 1rem; margin: 1rem 0; font-size: 0.88rem; }
    dt { color: var(--lg-muted); }
    dd { margin: 0; }
    .items { font-size: 0.86rem; }
    .totales { display: grid; grid-template-columns: auto 9rem; gap: 0.2rem 1rem; justify-content: end; margin-top: 0.6rem; font-size: 0.88rem; }
    .totales b { text-align: right; font-variant-numeric: tabular-nums; }
    .totales .grande { font-size: 1rem; }
    .acciones { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; margin-top: 1rem; }
    .baja { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; margin-top: 0.8rem; padding-top: 0.8rem; border-top: 1px solid var(--lg-line); }
    .baja input { flex: 1; min-width: 12rem; padding: 0.5rem; border: 1px solid var(--lg-line); border-radius: 0.5rem; font: inherit; }
    .baja small { flex-basis: 100%; color: var(--lg-muted); }
    .peligro { color: var(--lg-danger); }
    h4 { margin: 0.6rem 0 0; font-size: 0.9rem; color: var(--lg-muted); border-bottom: 1px solid var(--lg-line); padding-bottom: 0.3rem; }
    .lg-form { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .doble { grid-column: span 2; }
    .lg-form input, .lg-form select { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .radios { display: flex; gap: 1.2rem; flex-wrap: wrap; }
    .radios label { display: flex; gap: 0.45rem; align-items: center; font-weight: 400; }
    .radios input { width: auto !important; }
    .items-form { display: grid; gap: 0.45rem; }
    .item { display: grid; grid-template-columns: minmax(10rem, 1fr) 8rem 6rem 7rem 7rem 6.5rem auto; gap: 0.45rem; align-items: center; }
    .item.cabecera { font-size: 0.76rem; color: var(--lg-muted); }
    .num { text-align: right; }
    .quitar { border: 0; background: transparent; color: var(--lg-danger); cursor: pointer; padding: 0 0.4rem; }
    .cuotas { display: grid; gap: 0.4rem; }
    .cuota { display: grid; grid-template-columns: 5rem 9rem 11rem; gap: 0.45rem; align-items: center; font-size: 0.86rem; }
    .nota { font-size: 0.78rem; color: var(--lg-muted); }
    .error { color: var(--lg-danger); margin: 0; font-size: 0.86rem; }
    @media (max-width: 760px) {
      .lg-form { grid-template-columns: 1fr; }
      .doble { grid-column: auto; }
      .item { grid-template-columns: 1fr 1fr; }
      .item.cabecera { display: none; }
      dl { grid-template-columns: 1fr; }
    }
  `,
})
export class Facturacion implements OnInit {
  private readonly api = inject(CpeApi);
  private readonly guias = inject(GuiasApi);
  private readonly empresasApi = inject(EmpresasService);
  private readonly avisos = inject(MessageService);
  private readonly confirmacion = inject(ConfirmationService);
  private readonly store = inject(FinanzasStore);
  protected readonly empresa = inject(EmpresaActualService);
  /** En el portal del contador solo se consulta. */
  readonly soloConsulta = input(false);
  /** Emiten Ventas y Contabilidad (y dueño/admin); Finanzas consulta. */
  protected readonly puedeEditar = computed(() => {
    this.empresa.actual();
    return !this.soloConsulta() && (this.empresa.puede('ventas') || this.empresa.puede('contabilidad'));
  });

  protected readonly tipos = TIPOS_CPE;
  protected readonly estados = ESTADOS_CPE;
  protected readonly afectaciones = AFECTACIONES;
  protected readonly unidades = UNIDADES_CPE;
  protected readonly docCliente = DOC_CLIENTE;
  protected readonly detracciones = DETRACCIONES_CPE;
  protected readonly cuentas = CUENTAS_VENTA;
  protected readonly listaUnidades = Object.entries(UNIDADES_CPE);
  protected readonly listaAfectaciones = Object.entries(AFECTACIONES) as [Afectacion, string][];
  protected readonly bajaEstado: Record<string, string> = { preparada: 'por enviar', pendiente: 'en SUNAT', aceptada: 'aceptada', rechazada: 'rechazada', error: 'no enviada' };
  protected readonly manana = sumarDias(hoyLima(), 1);
  protected readonly filtrosTipo: { valor: FiltroTipo; nombre: string }[] = [
    { valor: 'todos', nombre: 'Todos' },
    { valor: '01', nombre: 'Facturas' },
    { valor: '03', nombre: 'Boletas' },
    { valor: 'notas', nombre: 'Notas' },
  ];
  protected readonly filtrosEstado: { valor: FiltroEstado; nombre: string }[] = [
    { valor: 'todos', nombre: 'Todos los estados' },
    { valor: 'borrador', nombre: 'Borradores' },
    { valor: 'vigentes', nombre: 'Aceptados' },
    { valor: 'problemas', nombre: 'Rechazados o sin enviar' },
    { valor: 'anulada', nombre: 'De baja' },
  ];

  protected readonly lista = signal<Cpe[]>([]);
  protected readonly cargando = signal(true);
  protected readonly conexion = signal<EstadoConexion | null>(null);
  protected readonly filtroTipo = signal<FiltroTipo>('todos');
  protected readonly filtroEstado = signal<FiltroEstado>('todos');
  protected readonly busqueda = signal('');
  protected readonly elegido = signal<Cpe | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly clientes = this.store.clientes;
  private empresaDatos = { razonSocial: '', ruc: '', direccion: '' };

  protected readonly visibles = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    const t = this.filtroTipo();
    const e = this.filtroEstado();
    const grupo: Record<FiltroEstado, EstadoCpe[] | null> = {
      todos: null,
      borrador: ['borrador'],
      vigentes: ['aceptada', 'observada'],
      problemas: ['rechazada', 'error'],
      anulada: ['anulada', 'baja_pendiente'],
    };
    return this.lista().filter(
      (c) =>
        (t === 'todos' || (t === 'notas' ? c.tipo === '07' || c.tipo === '08' : c.tipo === t)) &&
        (!grupo[e] || grupo[e].includes(c.estado)) &&
        (!q || [numeroCpe(c), c.cliente.nombre, c.cliente.numero].some((x) => (x ?? '').toLowerCase().includes(q))),
    );
  });
  protected readonly certPorVencer = computed(() => {
    const v = this.conexion()?.certVence;
    return !!v && v <= sumarDias(hoyLima(), 30);
  });

  // ─── Formulario ───
  protected dialogo = false;
  protected editandoId: string | null = null;
  protected conIgv = true;
  protected detraccion = '';
  protected motivoBaja = '';
  protected f: DatosCpe = this.vacio('01');
  private readonly tcApi = inject(TipoCambioService);
  protected readonly textoSbs = signal('');

  /** En dólares: propone el tipo de cambio SBS (venta) de hoy, si aún no lo escribieron. */
  protected proponerTc() {
    if (this.f.moneda !== 'USD') return;
    const f = this.f;
    void this.tcApi.sbs().then((tc) => {
      this.textoSbs.set(textoTc(tc));
      if (tc && f === this.f && f.moneda === 'USD' && !(Number(f.tipoCambio) > 0)) f.tipoCambio = tc.venta;
    });
  }
  protected filas: Fila[] = [];
  protected cuotas: { monto: number; fecha: string }[] = [];
  protected readonly referencia = signal<Cpe | null>(null);
  private readonly version = signal(0);
  protected readonly calc = computed<Totales>(() => {
    this.version();
    return totales(this.filas.map((r) => ({ cantidad: Number(r.cantidad), valorUnitario: this.valorUnitario(r), afectacion: r.afectacion })));
  });
  protected readonly tituloFormulario = computed(() => {
    const r = this.referencia();
    if (r) return `${TIPOS_CPE[this.f.tipo].corto} para ${TIPOS_CPE[r.tipo].corto.toLowerCase()} ${numeroCpe(r)}`;
    return `${this.editandoId ? 'Corregir' : 'Nueva'} ${TIPOS_CPE[this.f.tipo].corto.toLowerCase()}`;
  });

  async ngOnInit() {
    const [l, c] = await Promise.all([
      this.api.listar().catch(() => [] as Cpe[]),
      this.puedeEditar() ? this.guias.conexion().catch(() => null) : Promise.resolve(null),
    ]);
    this.lista.set(l);
    this.conexion.set(c);
    this.cargando.set(false);
  }

  // ─── Presentación ───
  protected numero = numeroCpe;
  protected fecha(f: string | null) {
    return f ? f.slice(0, 10).split('-').reverse().join('/') : '';
  }
  protected dinero(n: number | undefined) {
    return fmt.format(Number(n) || 0);
  }
  protected simbolo(c: Pick<Cpe, 'moneda'>) {
    return c.moneda === 'USD' ? 'US$' : 'S/';
  }
  protected referenciaDe(c: Cpe) {
    return c.referenciaId ? (this.lista().find((x) => x.id === c.referenciaId) ?? null) : null;
  }
  protected notasDe(c: Cpe) {
    return this.lista().filter((x) => x.referenciaId === c.id);
  }
  protected motivoNota(c: Cpe) {
    return (c.tipo === '07' ? MOTIVOS_NC : MOTIVOS_ND)[c.motivoCodigo] ?? c.motivoCodigo;
  }
  protected motivosNota() {
    return Object.entries(this.f.tipo === '07' ? MOTIVOS_NC : MOTIVOS_ND);
  }
  protected puedeDarDeBaja(c: Cpe) {
    return (c.estado === 'aceptada' || c.estado === 'observada') && !!c.fechaEmision && c.fechaEmision >= sumarDias(hoyLima(), -7);
  }

  protected async abrir(c: Cpe) {
    this.motivoBaja = '';
    this.elegido.set(c);
    // El detalle trae las bajas
    try {
      this.reemplazar(await this.api.ver(c.id));
    } catch {
      /* se muestra lo que hay en la lista */
    }
  }

  private reemplazar(c: Cpe) {
    this.lista.update((l) => (l.some((x) => x.id === c.id) ? l.map((x) => (x.id === c.id ? c : x)) : [c, ...l]));
    if (this.elegido()?.id === c.id) this.elegido.set(c);
  }

  // ─── Formulario ───
  private vacio(tipo: TipoCpe): DatosCpe {
    return { tipo, terceroId: '', moneda: 'PEN', items: [], formaPago: 'contado', cuentaContable: CUENTAS_VENTA[0]?.codigo ?? '7041', observaciones: '' };
  }
  private filaVacia(): Fila {
    return { descripcion: '', codigo: '', unidad: 'ZZ', cantidad: 1, precio: 0, afectacion: '10' };
  }
  private valorUnitario(r: Fila) {
    return this.conIgv ? valorDesdePrecio(Number(r.precio), r.afectacion) : Number(r.precio) || 0;
  }
  protected importeFila(r: Fila) {
    const v = Math.round(Number(r.cantidad) * this.valorUnitario(r) * 100) / 100;
    return this.conIgv && r.afectacion === '10' ? Math.round(v * 118) / 100 : v;
  }
  protected neto() {
    const d = DETRACCIONES_CPE.find((x) => x.codigo === this.detraccion);
    return netoACobrar(this.calc().total, this.f.tipo === '01' && d ? d.porcentaje : 0, this.f.moneda);
  }
  protected recalcular() {
    this.version.update((v) => v + 1);
    if (this.f.formaPago === 'credito' && this.cuotas.length) this.repartir(this.cuotas.length);
  }

  private abrirFormulario() {
    this.error.set(null);
    this.version.update((v) => v + 1);
    void this.store.asegurar();
    this.dialogo = true;
  }

  protected nuevo(tipo: TipoCpe) {
    this.editandoId = null;
    this.referencia.set(null);
    this.f = this.vacio(tipo);
    this.filas = [this.filaVacia()];
    this.cuotas = [];
    this.detraccion = '';
    this.conIgv = true;
    this.abrirFormulario();
  }

  protected editar(c: Cpe) {
    this.editandoId = c.id;
    this.elegido.set(null);
    this.referencia.set(this.referenciaDe(c));
    this.cargarDe(c);
    this.f.motivoCodigo = c.motivoCodigo;
    this.f.motivoTexto = c.motivoTexto;
    this.abrirFormulario();
  }

  /** Nota de crédito o débito sobre un comprobante aceptado. */
  protected nota(ref: Cpe, tipo: '07' | '08') {
    this.editandoId = null;
    this.elegido.set(null);
    this.referencia.set(ref);
    this.cargarDe(ref);
    this.f.tipo = tipo;
    this.f.referenciaId = ref.id;
    this.f.formaPago = 'contado';
    this.f.motivoCodigo = '';
    this.f.motivoTexto = '';
    this.f.observaciones = '';
    this.cuotas = [];
    this.detraccion = '';
    // Débito: se cobran conceptos nuevos (intereses, penalidades)
    if (tipo === '08') this.filas = [this.filaVacia()];
    this.abrirFormulario();
  }

  private cargarDe(c: Cpe) {
    this.conIgv = false;
    this.f = {
      ...this.vacio(c.tipo),
      terceroId: c.terceroId,
      moneda: c.moneda,
      tipoCambio: c.tipoCambio ?? undefined,
      formaPago: c.formaPago,
      cuentaContable: c.cuentaContable || CUENTAS_VENTA[0]?.codigo,
      observaciones: c.observaciones,
      referenciaId: c.referenciaId ?? undefined,
    };
    this.filas = c.items.map((i) => ({ descripcion: i.descripcion, codigo: i.codigo ?? '', unidad: i.unidad, cantidad: Number(i.cantidad), precio: Number(i.valorUnitario), afectacion: i.afectacion }));
    this.cuotas = c.cuotas.map((q) => ({ monto: Number(q.monto), fecha: q.fecha < this.manana ? this.manana : q.fecha }));
    this.detraccion = c.detraccion.codigo ?? '';
  }

  /** Anulación o devolución total: la nota va por el íntegro del comprobante. */
  protected cambioMotivo() {
    const r = this.referencia();
    if (r && this.f.tipo === '07' && ['01', '02', '06'].includes(this.f.motivoCodigo ?? '')) {
      this.conIgv = false;
      this.filas = r.items.map((i) => ({ descripcion: i.descripcion, codigo: i.codigo ?? '', unidad: i.unidad, cantidad: Number(i.cantidad), precio: Number(i.valorUnitario), afectacion: i.afectacion }));
      this.recalcular();
    }
  }

  protected agregarFila() {
    this.filas = [...this.filas, this.filaVacia()];
  }
  protected quitarFila(i: number) {
    this.filas = this.filas.filter((_, j) => j !== i);
    this.recalcular();
  }

  protected cambioForma() {
    if (this.f.formaPago === 'credito' && !this.cuotas.length) this.cambioNumeroCuotas(1);
  }
  protected cambioNumeroCuotas(n: number) {
    const k = Math.max(1, Math.min(36, Math.floor(Number(n) || 1)));
    const fechas = Array.from({ length: k }, (_, i) => this.cuotas[i]?.fecha ?? sumarDias(hoyLima(), 30 * (i + 1)));
    this.cuotas = fechas.map((fecha) => ({ monto: 0, fecha }));
    this.repartir(k);
  }
  private repartir(n: number) {
    const montos = repartirCuotas(this.neto(), n);
    this.cuotas = this.cuotas.map((q, i) => ({ ...q, monto: montos[i] ?? 0 }));
  }

  private validar(): string | null {
    const f = this.f;
    if (!f.terceroId) return 'Elige el cliente.';
    if (f.tipo === '01') {
      const t = this.clientes().find((x) => x.id === f.terceroId);
      if (t && t.tipoDocumento !== 'RUC') return 'Una factura necesita un cliente con RUC. Para personas usa boleta.';
    }
    if ((f.tipo === '07' || f.tipo === '08') && !f.motivoCodigo) return 'Elige el motivo de la nota.';
    if ((f.tipo === '07' || f.tipo === '08') && (f.motivoTexto ?? '').trim().length < 3) return 'Describe el sustento de la nota.';
    if (f.moneda === 'USD' && !(Number(f.tipoCambio) > 0)) return 'Indica el tipo de cambio.';
    if (this.filas.some((r) => r.descripcion.trim().length < 2 || !(Number(r.cantidad) > 0) || !(this.importeFila(r) > 0)))
      return 'Cada ítem necesita descripción, cantidad y precio mayores a cero.';
    if (f.tipo === '01' && f.formaPago === 'credito') {
      if (!this.cuotas.length) return 'Agrega al menos una cuota.';
      if (this.cuotas.some((q) => !(Number(q.monto) > 0) || !q.fecha || q.fecha <= hoyLima())) return 'Cada cuota necesita monto y una fecha posterior a hoy.';
      const suma = this.cuotas.reduce((a, q) => a + Number(q.monto), 0);
      if (Math.abs(suma - this.neto()) > 0.009) return `Las cuotas deben sumar ${this.dinero(this.neto())}.`;
    }
    return null;
  }

  protected async guardar() {
    const e = this.validar();
    this.error.set(e);
    if (e) return;
    const f = this.f;
    const det = DETRACCIONES_CPE.find((x) => x.codigo === this.detraccion);
    const datos: DatosCpe = {
      tipo: f.tipo,
      terceroId: f.terceroId,
      moneda: f.moneda,
      tipoCambio: f.moneda === 'USD' ? Number(f.tipoCambio) : undefined,
      items: this.filas.map((r) => ({
        descripcion: r.descripcion.trim(),
        codigo: r.codigo.trim() || undefined,
        unidad: r.unidad,
        cantidad: Number(r.cantidad),
        valorUnitario: this.valorUnitario(r),
        afectacion: r.afectacion,
      })),
      formaPago: f.tipo === '01' ? f.formaPago : 'contado',
      cuotas: f.tipo === '01' && f.formaPago === 'credito' ? this.cuotas.map((q) => ({ monto: Number(q.monto), fecha: q.fecha })) : undefined,
      detraccion: f.tipo === '01' && det ? { codigo: det.codigo, porcentaje: det.porcentaje } : undefined,
      referenciaId: f.tipo === '07' || f.tipo === '08' ? f.referenciaId : undefined,
      motivoCodigo: f.tipo === '07' || f.tipo === '08' ? f.motivoCodigo : undefined,
      motivoTexto: f.tipo === '07' || f.tipo === '08' ? f.motivoTexto?.trim() : undefined,
      observaciones: f.observaciones?.trim() || undefined,
      cuentaContable: f.cuentaContable,
    };
    this.ocupado.set(true);
    try {
      const r = await this.api.guardar(this.editandoId, datos);
      this.dialogo = false;
      const c = await this.api.ver(r.id);
      this.reemplazar(c);
      this.elegido.set(c);
      this.aviso('success', `${TIPOS_CPE[c.tipo].corto} guardada como borrador`, 'Revísala y emítela a SUNAT.');
    } catch (err) {
      this.error.set(mensajeError(err) ?? 'No se pudo guardar.');
    } finally {
      this.ocupado.set(false);
    }
  }

  // ─── SUNAT ───
  protected emitir(c: Cpe) {
    this.confirmacion.confirm({
      header: `Emitir ${TIPOS_CPE[c.tipo].corto.toLowerCase()}`,
      message: `${c.cliente.nombre} · ${this.simbolo(c)} ${this.dinero(c.total)}. Se numera, se firma con el certificado de la empresa y se envía a SUNAT con fecha de hoy. Tendrá validez legal.`,
      icon: 'pi pi-send',
      acceptLabel: 'Emitir',
      rejectLabel: 'Cancelar',
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () =>
        void this.accion(async () => {
          const n = await this.api.emitir(c.id);
          this.reemplazar(n);
          if (n.estado === 'aceptada' || n.estado === 'observada') {
            this.aviso('success', `${TIPOS_CPE[n.tipo].corto} ${numeroCpe(n)} aceptada por SUNAT`, n.ventaId ? 'Registrada en Ventas.' : n.ventaError || '');
          } else if (n.estado === 'rechazada') this.aviso('error', 'SUNAT rechazó el comprobante', 'Revisa el mensaje, corrígelo y vuelve a enviarlo.');
          else this.aviso('warn', 'No se pudo enviar a SUNAT', 'El comprobante conserva su número; vuelve a enviarlo.');
        }),
    });
  }

  protected darDeBaja(c: Cpe) {
    const motivo = this.motivoBaja.trim();
    if (motivo.length < 3) return this.aviso('warn', 'Escribe el motivo de la baja', 'Entre 3 y 100 caracteres.');
    this.confirmacion.confirm({
      header: `Dar de baja ${numeroCpe(c)}`,
      message: `Se comunicará a SUNAT que el comprobante queda sin efecto (${c.tipo === '03' || c.serie.startsWith('B') ? 'resumen diario' : 'comunicación de baja'}). Al ser aceptada, se anula también en Ventas. No se puede deshacer.`,
      icon: 'pi pi-ban',
      acceptLabel: 'Dar de baja',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () =>
        void this.accion(async () => {
          const n = await this.api.darDeBaja(c.id, motivo);
          this.motivoBaja = '';
          this.reemplazar(n);
          if (n.estado === 'anulada') this.aviso('success', 'Baja aceptada por SUNAT', numeroCpe(n));
          else if (n.estado === 'baja_pendiente') this.aviso('info', 'SUNAT aún procesa la baja', 'Consulta en unos minutos.');
          else this.aviso('error', 'SUNAT no aceptó la baja', 'Revisa el mensaje.');
        }),
    });
  }

  protected consultarBaja(c: Cpe) {
    void this.accion(async () => {
      const n = await this.api.consultarBaja(c.id);
      this.reemplazar(n);
      if (n.estado === 'baja_pendiente') this.aviso('info', 'SUNAT aún procesa la baja', 'Vuelve a consultar en unos minutos.');
    });
  }

  protected registrarVenta(c: Cpe) {
    void this.accion(async () => {
      const n = await this.api.registrarVenta(c.id);
      this.reemplazar(n);
      if (n.ventaId) this.aviso('success', 'Registrada en Ventas', numeroCpe(n));
    });
  }

  protected eliminar(c: Cpe) {
    this.confirmacion.confirm({
      header: 'Eliminar borrador',
      message: 'El borrador se elimina. Aún no tiene número ni se envió a SUNAT.',
      icon: 'pi pi-trash',
      acceptLabel: 'Sí, eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () =>
        void this.accion(async () => {
          await this.api.eliminar(c.id);
          this.lista.update((l) => l.filter((x) => x.id !== c.id));
          this.elegido.set(null);
        }),
    });
  }

  // ─── Archivos ───
  private async cargarEmpresa() {
    if (this.empresaDatos.ruc) return;
    try {
      const e = await this.empresasApi.actual();
      this.empresaDatos = { razonSocial: e.razonSocial, ruc: e.ruc ?? '', direccion: e.direccion ?? '' };
    } catch {
      /* el PDF sale sin los datos que falten */
    }
  }

  protected async pdf(c: Cpe) {
    await this.cargarEmpresa();
    const { pdfCpe } = await import('../../services/cpe-pdf');
    await pdfCpe({ cpe: c, referencia: this.referenciaDe(c), empresa: this.empresaDatos });
  }

  protected async descargar(c: Cpe, tipo: 'xml' | 'cdr') {
    try {
      const a = await this.api.archivo(c.id, tipo);
      await this.cargarEmpresa();
      const base = `${this.empresaDatos.ruc}-${a.nombre}`;
      const [blob, nombre] =
        tipo === 'xml'
          ? [new Blob([a.contenido], { type: 'application/xml' }), `${base}.xml`]
          : [new Blob([Uint8Array.from(atob(a.contenido), (x) => x.charCodeAt(0))], { type: 'application/zip' }), `R-${base}.zip`];
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombre;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      this.aviso('error', 'No se pudo descargar', mensajeError(e) ?? '');
    }
  }

  private async accion(fn: () => Promise<void>) {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    try {
      await fn();
    } catch (e) {
      this.aviso('error', 'No se pudo completar', mensajeError(e) ?? 'Revisa tu conexión.');
      const id = this.elegido()?.id;
      if (id) void this.api.ver(id).then((n) => this.reemplazar(n), () => undefined);
    } finally {
      this.ocupado.set(false);
    }
  }

  private aviso(severity: 'success' | 'info' | 'warn' | 'error', summary: string, detail: string) {
    this.avisos.add({ severity, summary, detail, life: 6000 });
  }
}
