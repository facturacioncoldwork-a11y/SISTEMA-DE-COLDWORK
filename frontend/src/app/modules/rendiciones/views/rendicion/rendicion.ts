import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { map } from 'rxjs';
import { mensajeError } from '../../../../core/api/errores';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { SupabaseService } from '../../../../core/supabase/services/supabase.service';
import type { CuentaFinanciera } from '../../../finanzas/models/finanzas.model';
import { FinanzasApi } from '../../../finanzas/services/finanzas-api.service';
import { dinero, hoy } from '../../../finanzas/utils/calculos';
import { ConfigEmpresaService } from '../../../configuracion/services/config-empresa.service';
import { DatosEmpresa } from '../../../servicios/services/datos-empresa.service';
import { comprimir } from '../../../servicios/services/fotos.service';
import {
  asientoRendicion,
  CATEGORIAS,
  ESTADOS,
  RendicionesApi,
  TIPOS_DOC,
  type Categoria,
  type Entrega,
  type Gasto,
  type NuevoGasto,
  type TipoDoc,
} from '../../services/rendiciones-api.service';

const BUCKET = 'rendiciones';

/**
 * Una rendición: el trabajador agrega sus gastos con foto del comprobante y la envía; Finanzas o
 * Contabilidad revisan cada gasto, aprueban (asiento automático) y Finanzas liquida la diferencia.
 */
@Component({
  selector: 'app-rendicion',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="lg">
      <header class="lg-hero">
        <div class="lg-hero__fila">
          <div>
            <div class="lg-hero__miga"><a routerLink="/rendiciones"><i class="pi pi-arrow-left"></i> Viáticos y rendiciones</a></div>
            @if (r(); as x) {
              <h1 class="lg-hero__titulo">{{ x.numero }} · {{ x.motivo }}</h1>
              <p class="lg-hero__sub">{{ nombre(x.trabajadorId) }} · {{ x.destino || 'Sin destino' }} · {{ fecha(x.desde) }} – {{ fecha(x.hasta) }}</p>
            }
          </div>
        </div>
      </header>

      <div class="lg-cuerpo">
        @if (r(); as x) {
          <section class="lg-kpis">
            <div class="lg-kpi" style="--c: #3b82f6"><small>Entregado</small><strong>{{ din(x.entregado) }}</strong><span class="pie">Salió de Caja</span></div>
            <div class="lg-kpi" style="--c: #f59e0b"><small>Gastado</small><strong>{{ din(gastado()) }}</strong><span class="pie">{{ gastos().length }} gastos</span></div>
            <div class="lg-kpi" [style.--c]="saldo() < 0 ? '#ef4444' : '#10b981'"><small>{{ saldo() >= 0 ? 'Debe devolver' : 'Se le reembolsa' }}</small><strong>{{ din(abs(saldo())) }}</strong><span class="pie">Diferencia al liquidar</span></div>
            <div class="lg-kpi" style="--c: #6366f1"><small>Estado</small><strong><span class="lg-chip" [class]="estados[x.estado].clase">{{ estados[x.estado].nombre }}</span></strong><span class="pie">{{ ayudaEstado() }}</span></div>
          </section>

          <section class="lg-card descargas">
            <div><b>Descargar</b><p>Con el formato de la empresa</p></div>
            @if (!x.trabajadorDni && x.estado !== 'aprobada' && x.estado !== 'liquidada' && (esDuenoDeLaRendicion() || gestor())) {
              <form class="dni" (ngSubmit)="guardarDni()">
                <input name="dni" inputmode="numeric" maxlength="8" placeholder="DNI del trabajador" [(ngModel)]="dni" aria-label="DNI del trabajador" />
                <button type="submit" class="lg-cta lg-cta--suave chico" [disabled]="ocupado()">Guardar DNI</button>
              </form>
            }
            <span class="espacio"></span>
            <button type="button" class="lg-cta lg-cta--suave" (click)="descargar('rendicion', 'pdf')" [disabled]="!gastos().length || generando()"><i class="pi pi-file-pdf"></i> Rendición</button>
            <button type="button" class="lg-cta lg-cta--suave" (click)="descargar('rendicion', 'excel')" [disabled]="!gastos().length || generando()"><i class="pi pi-file-excel"></i> Excel</button>
            @if (hayMovilidad()) {
              <button type="button" class="lg-cta lg-cta--suave" (click)="descargar('movilidad', 'pdf')" [disabled]="generando()"><i class="pi pi-file-pdf"></i> Planilla de movilidad</button>
              <button type="button" class="lg-cta lg-cta--suave" (click)="descargar('movilidad', 'excel')" [disabled]="generando()"><i class="pi pi-file-excel"></i> Excel</button>
            }
          </section>

          @if (x.estado === 'observada' && x.comentario) {
            <p class="aviso"><i class="pi pi-exclamation-triangle"></i> <span><b>Por corregir:</b> {{ x.comentario }}</span></p>
          }

          @if (editable()) {
            <section class="lg-card">
              <div class="lg-card__head"><div><h3>Agregar gasto</h3><p>Toma foto al comprobante en el momento: es lo que pide el contador</p></div></div>
              <form class="lg-form" (ngSubmit)="agregar()">
                <div><label for="g-f">Fecha</label><input id="g-f" name="f" type="date" [max]="hoy" [(ngModel)]="g.fecha" /></div>
                <div><label for="g-c">Tipo de gasto</label>
                  <select id="g-c" name="c" [(ngModel)]="g.categoria">
                    @for (c of categorias; track c[0]) { <option [value]="c[0]">{{ c[1].nombre }}</option> }
                  </select>
                </div>
                <div><label for="g-t">Comprobante</label>
                  <select id="g-t" name="t" [(ngModel)]="g.tipoDoc">
                    @for (t of tipos; track t[0]) { <option [value]="t[0]">{{ t[1] }}</option> }
                  </select>
                </div>
                <div><label for="g-m">Total pagado</label><input id="g-m" name="m" type="number" min="0" step="0.01" [(ngModel)]="g.total" /></div>
                @if (g.tipoDoc !== 'DJ') {
                  <div><label for="g-r">RUC del negocio {{ g.tipoDoc === '01' ? '' : '(opcional)' }}</label><input id="g-r" name="r" inputmode="numeric" maxlength="11" [(ngModel)]="g.ruc" /></div>
                  <div><label for="g-s">Serie y número {{ g.tipoDoc === '01' ? '' : '(opcional)' }}</label><input id="g-s" name="s" maxlength="30" placeholder="F001-1234" [(ngModel)]="g.serieNumero" /></div>
                  <div class="full"><label for="g-p">Negocio (opcional)</label><input id="g-p" name="p" maxlength="150" placeholder="Ej. Restaurante El Sabor" [(ngModel)]="g.proveedor" /></div>
                }
                <div class="full"><label for="g-d">{{ g.categoria === 'movilidad' ? 'Motivo del desplazamiento' : 'Detalle' }}</label><input id="g-d" name="d" maxlength="200" [placeholder]="g.categoria === 'movilidad' ? 'Ej. Traslado a planta del cliente' : 'Ej. Almuerzo de 3 técnicos'" [(ngModel)]="g.descripcion" /></div>
                @if (g.categoria === 'movilidad') {
                  <div><label for="g-de">Destino</label><input id="g-de" name="de" maxlength="120" placeholder="Ej. Planta Agrokasa – Pedregal" [(ngModel)]="g.destino" /></div>
                  <div><label for="g-dp">Dpto. / código (opcional)</label><input id="g-dp" name="dp" maxlength="40" placeholder="Ej. Arequipa" [(ngModel)]="g.dpto" /></div>
                  <div><label for="g-pr">N.° de proyecto (opcional)</label><input id="g-pr" name="pr" maxlength="40" placeholder="Ej. YG-PROY202600098" [(ngModel)]="g.proyecto" /></div>
                }
                <div class="full foto">
                  <label class="lg-cta lg-cta--suave">
                    <i [class]="subiendo() ? 'pi pi-spin pi-spinner' : 'pi pi-camera'"></i> {{ g.foto ? 'Cambiar foto' : 'Foto del comprobante' }}
                    <input type="file" accept="image/*,application/pdf" capture="environment" (change)="subirFoto($event)" hidden />
                  </label>
                  @if (g.foto) { <span class="lg-chip ok"><i class="pi pi-check"></i> Foto lista</span> }
                  @if (g.tipoDoc === 'DJ') { <small>Sin comprobante: queda como declaración jurada (movilidad o comidas en lugares que no emiten).</small> }
                  @if (g.tipoDoc === '01') { <small>Factura: el IGV ({{ din(g.total * 18 / 118) }}) se separa como crédito fiscal.</small> }
                </div>
                <div class="full lg-pie-dialogo"><button type="submit" class="lg-cta" [disabled]="ocupado()"><i class="pi pi-plus"></i> Agregar gasto</button></div>
              </form>
            </section>
          }

          <section class="lg-card lg-scroll">
            <div class="lg-card__head"><div><h3>Gastos</h3><p>{{ porCategoria() }}</p></div></div>
            <table class="lg-tabla">
              <thead><tr><th>Fecha</th><th>Gasto</th><th>Comprobante</th><th class="num">Total</th><th>Foto</th><th>Revisión</th><th></th></tr></thead>
              <tbody>
                @for (x of gastos(); track x.id) {
                  <tr>
                    <td>{{ fecha(x.fecha) }}</td>
                    <td><i [class]="cat(x.categoria).icono"></i> {{ x.descripcion }}<small class="sub">{{ cat(x.categoria).nombre }}{{ x.destino ? ' · ' + x.destino : '' }}{{ x.proyecto ? ' · ' + x.proyecto : '' }}</small></td>
                    <td>{{ tipoNombre(x.tipoDoc) }}<small class="sub">{{ x.serieNumero }} {{ x.ruc ? '· RUC ' + x.ruc : '' }} {{ x.proveedor }}</small></td>
                    <td class="num lg-mono">{{ din(x.total) }}@if (x.igv) {<small class="sub">IGV {{ din(x.igv) }}</small>}</td>
                    <td>
                      @if (x.foto) { <button type="button" class="enlace" (click)="verFoto(x.foto)"><i class="pi pi-image"></i> Ver</button> } @else { <small class="sub">Sin foto</small> }
                    </td>
                    <td>
                      <span class="lg-chip" [class]="x.estado === 'aceptado' ? 'ok' : x.estado === 'observado' ? 'agotado' : 'sin-punto'">{{ x.estado === 'aceptado' ? 'Aceptado' : x.estado === 'observado' ? 'Observado' : 'Pendiente' }}</span>
                      @if (x.observacion) { <small class="sub">{{ x.observacion }}</small> }
                    </td>
                    <td class="acc">
                      @if (revisable()) {
                        <button type="button" class="lg-cta lg-cta--suave chico" (click)="revisar(x, 'aceptado')" [disabled]="x.estado === 'aceptado'">Aceptar</button>
                        <button type="button" class="lg-cta lg-cta--suave chico" (click)="observarGasto(x)">Observar</button>
                      }
                      @if (editable()) {
                        <button type="button" class="icono" (click)="quitar(x)" aria-label="Quitar gasto"><i class="pi pi-trash"></i></button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="7" class="vacia">Aún no hay gastos. Agrégalos el mismo día con la foto del comprobante.</td></tr>
                }
              </tbody>
            </table>
          </section>

          <!-- Acciones según el estado -->
          <section class="lg-card acciones">
            @if (editable() && esDuenoDeLaRendicion()) {
              <div><b>¿Terminaste el viaje?</b><p>Envíala para que Contabilidad la revise. Después ya no se puede cambiar.</p></div>
              <button type="button" class="lg-cta" (click)="enviar()" [disabled]="ocupado() || !gastos().length"><i class="pi pi-send"></i> Enviar a revisión</button>
            }
            @if (revisable()) {
              <div class="crece">
                <b>Asiento que se generará</b>
                <table class="asiento">
                  @for (l of asiento(); track l.cuenta) {
                    <tr><td class="lg-mono">{{ l.cuenta }}</td><td>{{ l.nombre }}</td><td class="num">{{ l.debe ? soles(l.debe) : '' }}</td><td class="num">{{ l.haber ? soles(l.haber) : '' }}</td></tr>
                  }
                </table>
                <input class="comentario" [(ngModel)]="comentario" maxlength="500" placeholder="Si algo está mal, escribe qué debe corregir el trabajador" />
              </div>
              <div class="botones">
                <button type="button" class="lg-cta lg-cta--suave" (click)="devolver()" [disabled]="ocupado()"><i class="pi pi-replay"></i> Devolver al trabajador</button>
                <button type="button" class="lg-cta" (click)="aprobar()" [disabled]="ocupado() || !todosAceptados()" [title]="todosAceptados() ? '' : 'Acepta todos los gastos primero'"><i class="pi pi-check"></i> Aprobar y contabilizar</button>
              </div>
            }
            @if (x.estado === 'aprobada') {
              @if (empresa.puede('finanzas')) {
                <div class="crece">
                  <b>{{ saldo() === 0 ? 'Sin diferencia: se cierra tal cual.' : saldo() > 0 ? 'El trabajador devuelve ' + din(saldo()) : 'Se le reembolsa ' + din(-saldo()) }}</b>
                  @if (saldo() !== 0) {
                    <select [(ngModel)]="cuentaLiq">
                      <option value="">{{ saldo() > 0 ? 'Caja o banco donde lo devuelve' : 'Caja o banco desde donde se paga' }}</option>
                      @for (c of cuentasMoneda(); track c.id) { <option [value]="c.id">{{ c.nombre }}</option> }
                    </select>
                  }
                </div>
                <button type="button" class="lg-cta" (click)="liquidar()" [disabled]="ocupado() || (saldo() !== 0 && !cuentaLiq)"><i class="pi pi-wallet"></i> Liquidar</button>
              } @else {
                <div><b>Aprobada y contabilizada.</b><p>Finanzas cierra la diferencia con el trabajador.</p></div>
              }
            }
            @if (x.estado === 'liquidada') {
              <div><b>Rendición cerrada.</b><p>Todo quedó en Caja y en el Libro Diario.</p></div>
            }
            @if (x.estado === 'enviada' && !gestor()) {
              <div><b>Enviada.</b><p>Contabilidad la está revisando.</p></div>
            }
          </section>
        } @else {
          <div class="lg-vacio"><i class="pi pi-spin pi-spinner"></i></div>
        }
      </div>
    </div>
  `,
  styles: `
    .lg-card { margin-bottom: 1rem; }
    .lg-form input, .lg-form select, select, .comentario { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .foto { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; }
    .foto small { color: var(--lg-muted); font-size: 0.78rem; }
    .sub { display: block; font-size: 0.74rem; color: var(--lg-muted); }
    .vacia { text-align: center; color: var(--lg-muted); padding: 1.5rem; }
    .aviso { display: flex; gap: 0.6rem; padding: 0.8rem 1rem; border-radius: 0.8rem; background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; margin: 0 0 1rem; }
    .acc { white-space: nowrap; text-align: right; }
    .chico { padding: 0.3rem 0.6rem; font-size: 0.78rem; }
    .icono { border: 0; background: transparent; color: var(--lg-muted); cursor: pointer; padding: 0.3rem; }
    .enlace { border: 0; background: transparent; color: var(--lg-blue); cursor: pointer; font: inherit; }
    .acciones { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; }
    .acciones p { margin: 0.2rem 0 0; color: var(--lg-muted); font-size: 0.84rem; }
    .crece { flex: 1; min-width: 16rem; display: grid; gap: 0.5rem; }
    .botones { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .asiento { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
    .asiento td { padding: 0.25rem 0.4rem; border-bottom: 1px solid var(--lg-line); }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .descargas { display: flex; gap: 0.6rem; align-items: center; flex-wrap: wrap; }
    .descargas p { margin: 0.1rem 0 0; color: var(--lg-muted); font-size: 0.8rem; }
    .dni { display: flex; gap: 0.4rem; }
    .dni input { width: 10rem; }
    .espacio { flex: 1; }
  `,
})
export class Rendicion {
  private readonly api = inject(RendicionesApi);
  private readonly finanzas = inject(FinanzasApi);
  private readonly supabase = inject(SupabaseService);
  private readonly avisos = inject(MessageService);
  private readonly datos = inject(DatosEmpresa);
  private readonly config = inject(ConfigEmpresaService);
  protected readonly empresa = inject(EmpresaActualService);

  protected readonly estados = ESTADOS;
  protected readonly categorias = Object.entries(CATEGORIAS) as [Categoria, (typeof CATEGORIAS)[Categoria]][];
  protected readonly tipos = Object.entries(TIPOS_DOC) as [TipoDoc, string][];
  protected readonly hoy = hoy();

  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('id') ?? '')), { initialValue: '' });
  protected readonly r = signal<Entrega | null>(null);
  protected readonly gastos = signal<Gasto[]>([]);
  protected readonly ocupado = signal(false);
  protected readonly subiendo = signal(false);
  protected readonly cuentas = signal<CuentaFinanciera[]>([]);
  protected g: NuevoGasto = this.gastoVacio();
  protected comentario = '';
  protected cuentaLiq = '';

  protected readonly gestor = computed(() => {
    this.empresa.actual();
    return this.empresa.puede('finanzas') || this.empresa.puede('contabilidad');
  });
  protected readonly esDuenoDeLaRendicion = computed(() => this.r()?.trabajadorId === this.datos.yo().id);
  protected readonly editable = computed(() => {
    const x = this.r();
    return !!x && (x.estado === 'abierta' || x.estado === 'observada') && (this.esDuenoDeLaRendicion() || this.gestor());
  });
  protected readonly revisable = computed(() => this.r()?.estado === 'enviada' && this.gestor());
  protected readonly gastado = computed(() => Math.round(this.gastos().reduce((s, x) => s + x.total, 0) * 100) / 100);
  protected readonly saldo = computed(() => Math.round(((this.r()?.entregado ?? 0) - this.gastado()) * 100) / 100);
  protected readonly todosAceptados = computed(() => this.gastos().length > 0 && this.gastos().every((x) => x.estado === 'aceptado'));
  protected readonly asiento = computed(() => asientoRendicion(this.gastos(), this.r()?.moneda === 'USD' ? (this.r()?.tipoCambio ?? 1) : 1));
  protected readonly porCategoria = computed(() => {
    const t = new Map<string, number>();
    for (const x of this.gastos()) t.set(CATEGORIAS[x.categoria].nombre, (t.get(CATEGORIAS[x.categoria].nombre) ?? 0) + x.total);
    return [...t.entries()].map(([k, v]) => `${k} ${this.din(v)}`).join(' · ') || 'Comida, hospedaje, pasajes y movilidad del viaje';
  });
  protected readonly ayudaEstado = computed(() => {
    switch (this.r()?.estado) {
      case 'abierta': return 'El trabajador registra sus gastos';
      case 'observada': return 'Devuelta para corregir';
      case 'enviada': return 'Contabilidad la revisa';
      case 'aprobada': return 'Falta liquidar la diferencia';
      default: return 'Cerrada';
    }
  });

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) untracked(() => void this.cargar());
    });
  }

  private async cargar() {
    const d = await this.api.detalle(this.id()).catch(() => null);
    if (!d) return;
    const { gastos, ...entrega } = d;
    this.r.set(entrega);
    this.gastos.set(gastos);
    if (entrega.estado === 'aprobada' && this.empresa.puede('finanzas') && !this.cuentas().length) {
      this.cuentas.set(await this.finanzas.cuentas().catch(() => []));
    }
  }

  private gastoVacio(): NuevoGasto {
    return { fecha: hoy(), categoria: 'alimentacion', tipoDoc: '03', ruc: '', proveedor: '', serieNumero: '', descripcion: '', total: 0, destino: '', dpto: '', proyecto: '' };
  }

  protected cuentasMoneda() {
    return this.cuentas().filter((c) => c.activa && c.moneda === this.r()?.moneda && c.tipo !== 'detracciones');
  }

  protected async subirFoto(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    const empresa = this.empresa.id();
    if (!f || !empresa) return;
    this.subiendo.set(true);
    try {
      const pdf = f.type === 'application/pdf';
      const cuerpo = pdf ? f : await comprimir(f);
      const ruta = `${empresa}/${this.id()}/${crypto.randomUUID()}.${pdf ? 'pdf' : 'jpg'}`;
      const sb = await this.supabase.cliente();
      const { error } = await sb.storage.from(BUCKET).upload(ruta, cuerpo, { contentType: pdf ? 'application/pdf' : 'image/jpeg', upsert: false });
      if (error) throw error;
      this.g.foto = ruta;
    } catch {
      this.aviso('error', 'No se pudo subir la foto', 'Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      this.subiendo.set(false);
    }
  }

  protected async verFoto(ruta: string) {
    const sb = await this.supabase.cliente();
    const { data } = await sb.storage.from(BUCKET).createSignedUrl(ruta, 300);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener');
  }

  protected async agregar() {
    const g = this.g;
    if (!g.total || g.total <= 0) return this.aviso('warn', 'Falta el monto', 'Indica cuánto pagaste.');
    if (g.descripcion.trim().length < 2) return this.aviso('warn', 'Falta el detalle', 'Escribe qué fue (ej. almuerzo, pasaje Ica–Arequipa).');
    if (g.tipoDoc === '01' && (!/^(10|15|17|20)\d{9}$/.test(g.ruc ?? '') || !(g.serieNumero ?? '').trim())) {
      return this.aviso('warn', 'Datos de la factura', 'La factura necesita el RUC (11 dígitos) y la serie y número.');
    }
    if (g.ruc && !/^(10|15|17|20)\d{9}$/.test(g.ruc)) return this.aviso('warn', 'RUC inválido', 'El RUC tiene 11 dígitos.');
    if (g.categoria === 'movilidad' && (g.destino ?? '').trim().length < 2) return this.aviso('warn', 'Falta el destino', 'La planilla de movilidad pide a dónde fuiste.');
    await this.accion(async () => {
      await this.api.agregarGasto(this.id(), { ...g, ruc: g.tipoDoc === 'DJ' ? '' : g.ruc, foto: g.foto || undefined });
      this.g = { ...this.gastoVacio(), fecha: g.fecha, categoria: g.categoria, tipoDoc: g.tipoDoc };
    }, 'Gasto agregado');
  }

  // ── Formatos para descargar ──────────────────────────────────
  protected readonly generando = signal(false);
  protected dni = '';
  protected readonly hayMovilidad = computed(() => this.gastos().some((x) => x.categoria === 'movilidad'));

  protected guardarDni() {
    if (!/^\d{8}$/.test(this.dni.trim())) return this.aviso('warn', 'DNI inválido', 'El DNI tiene 8 dígitos.');
    void this.accion(() => this.api.guardarDni(this.id(), this.dni.trim()), 'DNI guardado');
  }

  protected async descargar(formato: 'rendicion' | 'movilidad', tipo: 'pdf' | 'excel') {
    const x = this.r();
    const e = this.empresa.actual();
    if (!x || !e) return;
    const cfg = this.config.config();
    const datos = {
      empresa: { razonSocial: e.razonSocial, ruc: e.ruc ?? '' },
      representante: { nombre: cfg.representanteNombre, dni: cfg.representanteDni },
      trabajador: { nombre: this.nombre(x.trabajadorId), dni: x.trabajadorDni },
      entrega: x,
      gastos: this.gastos(),
    };
    if (formato === 'movilidad' && (!x.trabajadorDni || !cfg.representanteNombre)) {
      this.aviso('warn', 'Faltan datos para la planilla', 'SUNAT pide el DNI del trabajador y quién firma por la empresa (Sistema → Configuración). Sin ellos la planilla no sustenta el gasto.');
    }
    this.generando.set(true);
    try {
      const docs = await import('../../services/rendicion-docs');
      if (formato === 'rendicion') await (tipo === 'pdf' ? docs.pdfRendicion(datos) : docs.excelRendicion(datos));
      else await (tipo === 'pdf' ? docs.pdfMovilidad(datos) : docs.excelMovilidad(datos));
    } catch {
      this.aviso('error', 'No se pudo generar el archivo', 'Inténtalo de nuevo.');
    } finally {
      this.generando.set(false);
    }
  }

  protected quitar(x: Gasto) {
    void this.accion(() => this.api.quitarGasto(x.id), 'Gasto quitado');
  }

  protected enviar() {
    void this.accion(() => this.api.enviar(this.id()), 'Enviada a revisión');
  }

  protected revisar(x: Gasto, estado: 'aceptado' | 'observado', obs?: string) {
    void this.accion(() => this.api.revisarGasto(x.id, estado, obs));
  }

  protected observarGasto(x: Gasto) {
    const obs = this.comentario.trim() || 'Revisar este comprobante';
    this.revisar(x, 'observado', obs);
  }

  protected devolver() {
    if (this.comentario.trim().length < 3) return this.aviso('warn', 'Escribe qué corregir', 'El trabajador verá tu comentario.');
    void this.accion(() => this.api.observar(this.id(), this.comentario.trim()), 'Devuelta al trabajador').then(() => (this.comentario = ''));
  }

  protected aprobar() {
    void this.accion(() => this.api.aprobar(this.id()).then(() => undefined), 'Aprobada y contabilizada', 'El asiento ya está en el Libro Diario.');
  }

  protected liquidar() {
    void this.accion(() => this.api.liquidar(this.id(), { cuentaId: this.cuentaLiq || undefined }), 'Rendición liquidada', 'Quedó registrado en Caja.');
  }

  private async accion(fn: () => Promise<unknown>, ok?: string, detalle?: string) {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    try {
      await fn();
      if (ok) this.aviso('success', ok, detalle ?? '');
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

  protected cat(c: Categoria) {
    return CATEGORIAS[c];
  }
  protected tipoNombre(t: TipoDoc) {
    return t === 'DJ' ? 'Declaración jurada' : TIPOS_DOC[t];
  }
  protected nombre(id: string) {
    return this.datos.persona(id)?.nombre ?? (id === this.datos.yo().id ? this.datos.yo().nombre : '');
  }
  protected din(n: number) {
    return dinero(n, this.r()?.moneda ?? 'PEN');
  }
  protected soles(n: number) {
    return dinero(n, 'PEN');
  }
  protected abs(n: number) {
    return Math.abs(n);
  }
  protected fecha(f: string) {
    return f.split('-').reverse().join('/');
  }
}
