import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { mensajeError } from '../../../../core/api/errores';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { EmpresasService } from '../../../empresas/services/empresas.service';
import type { Tercero } from '../../../finanzas/models/finanzas.model';
import { FinanzasApi } from '../../../finanzas/services/finanzas-api.service';
import type { Producto } from '../../models/logistica.model';
import {
  DOCUMENTOS,
  DOCUMENTOS_REL,
  ESTADOS_GUIA,
  GuiasApi,
  MODALIDADES,
  MOTIVOS,
  UNIDADES_SUNAT,
  unidadSunat,
  type DatosGuia,
  type Direccion,
  type EstadoConexion,
  type EstadoGuia,
  type Guia,
} from '../../services/guias-api.service';
import { ProductosService } from '../../services/productos.service';

type Filtro = EstadoGuia | 'todas';

const hoyLima = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const TIPO_DOC: Record<string, string> = { RUC: '6', DNI: '1', CE: '4', OTRO: '0' };

/**
 * Guías de remisión electrónicas (remitente): se preparan aquí, se firman con el certificado de la
 * empresa y se envían a SUNAT por su API. SUNAT no tiene ambiente de pruebas: cada envío es real.
 */
@Component({
  selector: 'app-guias',
  imports: [FormsModule, DialogModule, DatePipe, RouterLink],
  template: `
    @if (!puedeEditar()) {
      <div class="aviso"><i class="pi pi-eye"></i><span>Consulta de guías: puedes verlas y descargar su PDF, XML y constancia. Las prepara y emite el área de Logística.</span></div>
    }
    @if (conexion(); as c) {
      @if (!c.configurado) {
        <div class="aviso">
          <i class="pi pi-link"></i>
          <span>La empresa aún no está conectada con SUNAT. Puedes preparar guías; para emitirlas, el dueño o un administrador registra las credenciales en
            @if (empresa.esAdmin()) { <a routerLink="/configuracion">Configuración → Conexión con SUNAT</a>. } @else { Configuración → Conexión con SUNAT. }</span>
        </div>
      } @else if (certPorVencer()) {
        <div class="aviso"><i class="pi pi-exclamation-triangle"></i><span>El certificado digital vence el {{ fecha(c.certVence ?? null) }}. Renuévalo a tiempo para seguir emitiendo.</span></div>
      }
    }

    <div class="lg-toolbar">
      <div class="lg-seg" role="group" aria-label="Estado">
        @for (f of filtros; track f.valor) {
          <button type="button" [class.on]="filtro() === f.valor" (click)="filtro.set(f.valor)">{{ f.nombre }}</button>
        }
      </div>
      <input class="buscar" type="search" placeholder="Buscar destinatario, número o dirección" aria-label="Buscar" [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />
      <span class="espacio"></span>
      @if (puedeEditar()) { <button type="button" class="lg-cta" (click)="nueva()"><i class="pi pi-plus"></i> Nueva guía</button> }
    </div>

    <section class="lg-card lg-scroll">
      <table class="lg-tabla">
        <thead><tr><th>Guía</th><th>Traslado</th><th>Destinatario</th><th>Motivo</th><th>Llegada</th><th>Estado</th></tr></thead>
        <tbody>
          @for (g of visibles(); track g.id) {
            <tr class="clic" (click)="abrir(g)">
              <td class="lg-mono">{{ numero(g) }}</td>
              <td>{{ fecha(g.fechaTraslado) }}</td>
              <td>{{ g.destinatario.nombre }}</td>
              <td>{{ motivos[g.motivo] }}</td>
              <td class="corta">{{ g.llegada.direccion }}</td>
              <td><span class="lg-chip" [class]="estados[g.estado].clase">{{ estados[g.estado].nombre }}</span></td>
            </tr>
          } @empty {
            <tr><td colspan="6" class="vacia">{{ cargando() ? 'Cargando…' : 'Sin guías en esta lista.' }}</td></tr>
          }
        </tbody>
      </table>
    </section>

    <!-- Detalle -->
    <p-dialog [header]="elegida() ? 'Guía ' + numero(elegida()!) : ''" [visible]="!!elegida()" (visibleChange)="!$event && elegida.set(null)" [modal]="true" [style]="{ width: '52rem' }" [breakpoints]="{ '760px': '96vw' }">
      @if (elegida(); as g) {
        <div class="estado-linea">
          <span class="lg-chip" [class]="estados[g.estado].clase">{{ estados[g.estado].nombre }}</span>
          @if (g.enviadoEn) { <small>Enviada el {{ g.enviadoEn | date: 'dd/MM/yyyy HH:mm' }}</small> }
          <small>Preparada por {{ g.creadoNombre }}</small>
        </div>
        @if (g.sunatMensaje) {
          <p class="sunat" [class.mal]="g.estado === 'rechazada' || (g.estado !== 'aceptada' && g.estado !== 'pendiente')" [class.ok]="g.estado === 'aceptada'">
            <b>SUNAT{{ g.sunatCodigo ? ' · ' + g.sunatCodigo : '' }}:</b> {{ g.sunatMensaje }}
          </p>
        }
        @if (g.estado === 'pendiente') { <p class="sunat">SUNAT está procesando la guía. Consulta en unos segundos.</p> }
        @if (g.estado === 'anulada') { <p class="sunat mal"><b>Anulada:</b> {{ g.motivoAnulacion }}</p> }
        <dl>
          <dt>Inicio del traslado</dt><dd>{{ fecha(g.fechaTraslado) }}</dd>
          <dt>Motivo</dt><dd>{{ motivos[g.motivo] }}{{ g.motivoDetalle ? ': ' + g.motivoDetalle : '' }}</dd>
          <dt>Destinatario</dt><dd>{{ g.destinatario.nombre }} · {{ documentos[g.destinatario.tipoDoc] }} {{ g.destinatario.numero }}</dd>
          <dt>Partida</dt><dd>{{ g.partida.direccion }} · {{ g.partida.ubigeo }}</dd>
          <dt>Llegada</dt><dd>{{ g.llegada.direccion }} · {{ g.llegada.ubigeo }}</dd>
          <dt>Transporte</dt>
          <dd>
            @if (g.modalidad === '01') { Público · {{ g.transportista.nombre }} (RUC {{ g.transportista.ruc }}) }
            @else if (g.vehiculoM1l) { Privado · vehículo M1 o L }
            @else { Privado · placa {{ g.vehiculo.placa }} · {{ g.conductor.nombres }} {{ g.conductor.apellidos }} (licencia {{ g.conductor.licencia }}) }
          </dd>
          <dt>Peso bruto</dt><dd>{{ g.peso }} {{ g.unidadPeso === 'TNE' ? 't' : 'kg' }}{{ g.bultos ? ' · ' + g.bultos + ' bulto(s)' : '' }}</dd>
          @if (g.documentoRel.numero) { <dt>Documento relacionado</dt><dd>{{ docRel[g.documentoRel.tipo ?? ''] }} {{ g.documentoRel.numero }}</dd> }
        </dl>
        <table class="lg-tabla items">
          <thead><tr><th>Descripción</th><th>Unidad</th><th class="num">Cantidad</th></tr></thead>
          <tbody>
            @for (it of g.items; track $index) { <tr><td>{{ it.descripcion }}</td><td>{{ unidades[it.unidad] ?? it.unidad }}</td><td class="num">{{ it.cantidad }}</td></tr> }
          </tbody>
        </table>
        <div class="acciones">
          <button type="button" class="lg-cta lg-cta--suave" (click)="pdf(g)"><i class="pi pi-file-pdf"></i> PDF</button>
          @if (g.hash) { <button type="button" class="lg-cta lg-cta--suave" (click)="descargar(g, 'xml')"><i class="pi pi-code"></i> XML</button> }
          @if (g.estado === 'aceptada' || g.estado === 'rechazada' || g.estado === 'anulada') {
            <button type="button" class="lg-cta lg-cta--suave" (click)="descargar(g, 'cdr')"><i class="pi pi-verified"></i> Constancia SUNAT</button>
          }
          @if (puedeEditar()) {
          <button type="button" class="lg-cta lg-cta--suave" (click)="duplicar(g)"><i class="pi pi-copy"></i> Duplicar</button>
          <span class="espacio"></span>
          @if (g.estado === 'borrador') { <button type="button" class="lg-cta lg-cta--suave peligro" (click)="eliminar(g)" [disabled]="ocupado()">Eliminar</button> }
          @if (g.estado === 'aceptada') {
            <input class="motivo" [(ngModel)]="motivoBaja" maxlength="200" placeholder="Motivo de la baja" aria-label="Motivo de la baja" title="La baja se hace en SUNAT Operaciones en Línea; aquí se registra para tu control." />
            <button type="button" class="lg-cta lg-cta--suave peligro" (click)="anular(g)" [disabled]="ocupado()">Registrar baja</button>
          }
          @if (g.estado === 'borrador' || g.estado === 'rechazada') {
            <button type="button" class="lg-cta lg-cta--suave" (click)="editar(g)"><i class="pi pi-pencil"></i> Corregir</button>
            <button type="button" class="lg-cta" (click)="emitir(g)" [disabled]="ocupado() || !conexion()?.configurado">
              <i [class]="ocupado() ? 'pi pi-spin pi-spinner' : 'pi pi-send'"></i> Emitir a SUNAT
            </button>
          }
          @if (g.estado === 'pendiente') {
            <button type="button" class="lg-cta" (click)="consultar(g)" [disabled]="ocupado()"><i [class]="ocupado() ? 'pi pi-spin pi-spinner' : 'pi pi-refresh'"></i> Consultar SUNAT</button>
          }
          }
        </div>
      }
    </p-dialog>

    <!-- Formulario -->
    <p-dialog [header]="editandoId ? 'Corregir guía ' + editandoNumero : 'Nueva guía de remisión'" [(visible)]="dialogo" [modal]="true" [style]="{ width: '60rem' }" [breakpoints]="{ '900px': '98vw' }">
      <form class="lg-form" (ngSubmit)="guardar()">
        <h4 class="full">Traslado</h4>
        <div><label for="g-ser">Serie</label><input id="g-ser" name="ser" maxlength="4" [(ngModel)]="f.serie" [disabled]="!!editandoId" (ngModelChange)="f.serie = $event.toUpperCase()" /></div>
        <div><label for="g-fec">Inicio del traslado</label><input id="g-fec" name="fec" type="date" [min]="hoy" [(ngModel)]="f.fechaTraslado" /></div>
        <div><label for="g-mot">Motivo</label>
          <select id="g-mot" name="mot" [(ngModel)]="f.motivo" (ngModelChange)="cambioMotivo()">
            @for (m of listaMotivos; track m[0]) { <option [value]="m[0]">{{ m[1] }}</option> }
          </select>
        </div>
        @if (f.motivo === '13') { <div><label for="g-mdet">Describe el motivo</label><input id="g-mdet" name="mdet" maxlength="100" [(ngModel)]="f.motivoDetalle" /></div> }
        <div><label for="g-drt">Documento relacionado</label>
          <select id="g-drt" name="drt" [(ngModel)]="rel.tipo"><option value="">Ninguno</option>
            @for (d of listaDocRel; track d[0]) { <option [value]="d[0]">{{ d[1] }}</option> }
          </select>
        </div>
        @if (rel.tipo) { <div><label for="g-drn">Serie y número</label><input id="g-drn" name="drn" maxlength="13" placeholder="F001-123" [(ngModel)]="rel.numero" /></div> }

        <h4 class="full">Destinatario</h4>
        <div class="full"><label for="g-ter">Cliente o proveedor registrado</label>
          <select id="g-ter" name="ter" [ngModel]="terceroId" (ngModelChange)="usarTercero($event)">
            <option value="">Escribir los datos</option>
            @for (t of terceros(); track t.id) { <option [value]="t.id">{{ t.razonSocial }} · {{ t.numeroDocumento }}</option> }
          </select>
        </div>
        <div><label for="g-dtd">Documento</label>
          <select id="g-dtd" name="dtd" [(ngModel)]="f.destinatario.tipoDoc">@for (d of listaDocs; track d[0]) { <option [value]="d[0]">{{ d[1] }}</option> }</select>
        </div>
        <div><label for="g-dnu">Número</label><input id="g-dnu" name="dnu" maxlength="15" [(ngModel)]="f.destinatario.numero" /></div>
        <div class="doble"><label for="g-dno">Nombre o razón social</label><input id="g-dno" name="dno" maxlength="200" [(ngModel)]="f.destinatario.nombre" /></div>

        <h4 class="full">Partida y llegada</h4>
        <datalist id="g-direcciones">@for (d of direcciones(); track d.ubigeo + d.direccion) { <option [value]="d.direccion">{{ d.ubigeo }}</option> }</datalist>
        <div><label for="g-pub">Ubigeo de partida</label><input id="g-pub" name="pub" inputmode="numeric" maxlength="6" placeholder="150101" [(ngModel)]="f.partida.ubigeo" /></div>
        <div class="doble"><label for="g-pdi">Dirección de partida</label><input id="g-pdi" name="pdi" maxlength="200" list="g-direcciones" [(ngModel)]="f.partida.direccion" (ngModelChange)="completarUbigeo(f.partida)" /></div>
        <div><label for="g-lub">Ubigeo de llegada</label><input id="g-lub" name="lub" inputmode="numeric" maxlength="6" placeholder="150140" [(ngModel)]="f.llegada.ubigeo" /></div>
        <div class="doble"><label for="g-ldi">Dirección de llegada</label><input id="g-ldi" name="ldi" maxlength="200" list="g-direcciones" [(ngModel)]="f.llegada.direccion" (ngModelChange)="completarUbigeo(f.llegada)" /></div>
        @if (f.motivo === '04') {
          <div><label for="g-pes">Establecimiento de partida</label><input id="g-pes" name="pes" inputmode="numeric" maxlength="4" placeholder="0000" [(ngModel)]="f.partida.establecimiento" /></div>
          <div><label for="g-les">Establecimiento de llegada</label><input id="g-les" name="les" inputmode="numeric" maxlength="4" placeholder="0001" [(ngModel)]="f.llegada.establecimiento" /></div>
        }
        <p class="full nota">El ubigeo es el código INEI de 6 dígitos del distrito (ej. 150101 Lima, 150140 Santiago de Surco).</p>

        <h4 class="full">Transporte</h4>
        <div class="full radios" role="radiogroup" aria-label="Modalidad">
          @for (m of listaModalidades; track m[0]) {
            <label><input type="radio" name="mod" [value]="m[0]" [(ngModel)]="f.modalidad" /> {{ m[1] }}</label>
          }
        </div>
        @if (f.modalidad === '01') {
          <datalist id="g-transportistas">@for (t of transportistas(); track t.ruc) { <option [value]="t.ruc">{{ t.nombre }}</option> }</datalist>
          <div><label for="g-tru">RUC del transportista</label><input id="g-tru" name="tru" maxlength="11" inputmode="numeric" list="g-transportistas" [(ngModel)]="tra.ruc" (ngModelChange)="completarTransportista()" /></div>
          <div><label for="g-tno">Razón social</label><input id="g-tno" name="tno" maxlength="200" [(ngModel)]="tra.nombre" /></div>
          <div><label for="g-tmt">Registro MTC (opcional)</label><input id="g-tmt" name="tmt" maxlength="20" [(ngModel)]="tra.mtc" /></div>
        } @else {
          <div class="full"><label class="check"><input type="checkbox" name="m1l" [(ngModel)]="f.vehiculoM1l" /> Vehículo de categoría M1 o L (auto o moto): no se indica placa ni conductor</label></div>
          @if (!f.vehiculoM1l) {
            <datalist id="g-conductores">@for (c of conductores(); track c.numero) { <option [value]="c.numero">{{ c.nombres }} {{ c.apellidos }}</option> }</datalist>
            <div><label for="g-pla">Placa</label><input id="g-pla" name="pla" maxlength="8" placeholder="ABC123" [(ngModel)]="veh.placa" (ngModelChange)="veh.placa = $event.toUpperCase()" /></div>
            <div><label for="g-ctd">Documento del conductor</label>
              <select id="g-ctd" name="ctd" [(ngModel)]="con.tipoDoc"><option value="1">DNI</option><option value="4">Carné de extranjería</option><option value="7">Pasaporte</option></select>
            </div>
            <div><label for="g-cnu">Número</label><input id="g-cnu" name="cnu" maxlength="12" list="g-conductores" [(ngModel)]="con.numero" (ngModelChange)="completarConductor()" /></div>
            <div><label for="g-cno">Nombres</label><input id="g-cno" name="cno" maxlength="100" [(ngModel)]="con.nombres" /></div>
            <div><label for="g-cap">Apellidos</label><input id="g-cap" name="cap" maxlength="100" [(ngModel)]="con.apellidos" /></div>
            <div><label for="g-cli">Licencia de conducir</label><input id="g-cli" name="cli" maxlength="10" placeholder="Q12345678" [(ngModel)]="con.licencia" (ngModelChange)="con.licencia = $event.toUpperCase()" /></div>
          }
        }

        <h4 class="full">Bienes</h4>
        <datalist id="g-productos">@for (p of productos(); track p.id) { <option [value]="p.nombre">{{ p.sku }}</option> }</datalist>
        <div class="full bienes">
          @for (it of f.items; track $index; let i = $index) {
            <div class="bien">
              <input [name]="'bd' + i" maxlength="250" placeholder="Descripción" list="g-productos" [(ngModel)]="it.descripcion" (ngModelChange)="completarProducto(it)" aria-label="Descripción" />
              <input [name]="'bc' + i" type="number" min="0" step="any" placeholder="Cantidad" [(ngModel)]="it.cantidad" aria-label="Cantidad" />
              <select [name]="'bu' + i" [(ngModel)]="it.unidad" aria-label="Unidad">@for (u of listaUnidades; track u[0]) { <option [value]="u[0]">{{ u[1] }}</option> }</select>
              <button type="button" class="quitar" (click)="quitarItem(i)" [disabled]="f.items.length === 1" aria-label="Quitar bien"><i class="pi pi-trash"></i></button>
            </div>
          }
          <button type="button" class="lg-cta lg-cta--suave" (click)="agregarItem()" [disabled]="f.items.length >= 300"><i class="pi pi-plus"></i> Agregar bien</button>
        </div>
        <div><label for="g-pes2">Peso bruto total</label><input id="g-pes2" name="peso" type="number" min="0" step="0.001" [(ngModel)]="f.peso" /></div>
        <div><label for="g-upe">Unidad de peso</label><select id="g-upe" name="upe" [(ngModel)]="f.unidadPeso"><option value="KGM">Kilogramos</option><option value="TNE">Toneladas</option></select></div>
        <div><label for="g-bul">Bultos (opcional)</label><input id="g-bul" name="bul" type="number" min="1" step="1" [(ngModel)]="f.bultos" /></div>
        <div class="full"><label for="g-obs">Observaciones</label><input id="g-obs" name="obs" maxlength="250" [(ngModel)]="f.observaciones" /></div>

        @if (error(); as e) { <p class="full error"><i class="pi pi-exclamation-circle"></i> {{ e }}</p> }
        <div class="full lg-pie-dialogo">
          <button type="button" class="lg-cta lg-cta--suave" (click)="dialogo = false">Cancelar</button>
          <button type="submit" class="lg-cta" [disabled]="ocupado()"><i class="pi pi-check"></i> Guardar borrador</button>
        </div>
      </form>
    </p-dialog>
  `,
  styles: `
    .aviso { display: flex; gap: 0.6rem; align-items: flex-start; margin-bottom: 1rem; padding: 0.7rem 0.9rem; border-radius: 0.6rem; background: #fefce8; border: 1px solid #fde68a; font-size: 0.88rem; }
    .aviso a { font-weight: 600; }
    .buscar { flex: 1; min-width: 12rem; max-width: 24rem; padding: 0.5rem 0.7rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; }
    .espacio { flex: 1; }
    .clic { cursor: pointer; }
    .clic:hover td { background: var(--lg-soft); }
    .corta { max-width: 18rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .vacia { text-align: center; color: var(--lg-muted); padding: 1.5rem; }
    .estado-linea { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; color: var(--lg-muted); }
    .sunat { margin: 0.8rem 0 0; padding: 0.6rem 0.8rem; border-radius: 0.5rem; background: #f1f5f9; font-size: 0.86rem; white-space: pre-line; }
    .sunat.ok { background: #ecfdf5; }
    .sunat.mal { background: #fef2f2; color: #991b1b; }
    dl { display: grid; grid-template-columns: 11rem 1fr; gap: 0.35rem 1rem; margin: 1rem 0; font-size: 0.88rem; }
    dt { color: var(--lg-muted); }
    dd { margin: 0; }
    .items { font-size: 0.86rem; }
    .acciones { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; margin-top: 1rem; }
    .peligro { color: var(--lg-danger); }
    .motivo { flex: 1; min-width: 10rem; padding: 0.5rem; border: 1px solid var(--lg-line); border-radius: 0.5rem; font: inherit; }
    h4 { margin: 0.6rem 0 0; font-size: 0.9rem; color: var(--lg-muted); border-bottom: 1px solid var(--lg-line); padding-bottom: 0.3rem; }
    .lg-form { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .doble { grid-column: span 2; }
    .lg-form input, .lg-form select { width: 100%; padding: 0.55rem; border: 1px solid var(--lg-line); border-radius: 0.6rem; font: inherit; background: #fff; }
    .radios { display: flex; gap: 1.2rem; flex-wrap: wrap; }
    .radios label, .check { display: flex; gap: 0.45rem; align-items: center; font-weight: 400; }
    .radios input, .check input { width: auto !important; }
    .bienes { display: grid; gap: 0.45rem; }
    .bien { display: grid; grid-template-columns: 1fr 7rem 10rem auto; gap: 0.45rem; }
    .quitar { border: 0; background: transparent; color: var(--lg-danger); cursor: pointer; padding: 0 0.4rem; }
    .nota { margin: 0; font-size: 0.78rem; color: var(--lg-muted); }
    .error { color: var(--lg-danger); margin: 0; font-size: 0.86rem; }
    @media (max-width: 760px) {
      .lg-form { grid-template-columns: 1fr; }
      .doble { grid-column: auto; }
      .bien { grid-template-columns: 1fr 1fr; }
      dl { grid-template-columns: 1fr; }
    }
  `,
})
export class Guias implements OnInit {
  private readonly api = inject(GuiasApi);
  private readonly finanzas = inject(FinanzasApi);
  private readonly productosApi = inject(ProductosService);
  private readonly empresasApi = inject(EmpresasService);
  private readonly avisos = inject(MessageService);
  private readonly confirmacion = inject(ConfirmationService);
  protected readonly empresa = inject(EmpresaActualService);
  /** Preparar, emitir y dar de baja: Logística o el permiso Guías (y dueño/admin). El resto solo consulta. */
  protected readonly puedeEditar = computed(() => this.empresa.puede('logistica') || this.empresa.puede('guias'));

  protected readonly motivos = MOTIVOS;
  protected readonly documentos = DOCUMENTOS;
  protected readonly docRel = DOCUMENTOS_REL;
  protected readonly unidades = UNIDADES_SUNAT;
  protected readonly estados = ESTADOS_GUIA;
  protected readonly listaMotivos = Object.entries(MOTIVOS);
  protected readonly listaDocs = Object.entries(DOCUMENTOS);
  protected readonly listaDocRel = Object.entries(DOCUMENTOS_REL);
  protected readonly listaUnidades = Object.entries(UNIDADES_SUNAT);
  protected readonly listaModalidades = Object.entries(MODALIDADES) as ['01' | '02', string][];
  protected readonly hoy = hoyLima();
  protected readonly filtros: { valor: Filtro; nombre: string }[] = [
    { valor: 'todas', nombre: 'Todas' },
    { valor: 'borrador', nombre: 'Borradores' },
    { valor: 'pendiente', nombre: 'En SUNAT' },
    { valor: 'aceptada', nombre: 'Aceptadas' },
    { valor: 'rechazada', nombre: 'Rechazadas' },
  ];

  protected readonly lista = signal<Guia[]>([]);
  protected readonly cargando = signal(true);
  protected readonly conexion = signal<EstadoConexion | null>(null);
  protected readonly terceros = signal<Tercero[]>([]);
  protected readonly productos = signal<Producto[]>([]);
  protected readonly filtro = signal<Filtro>('todas');
  protected readonly busqueda = signal('');
  protected readonly elegida = signal<Guia | null>(null);
  protected readonly ocupado = signal(false);
  protected readonly error = signal<string | null>(null);
  private empresaDatos = { razonSocial: '', ruc: '', direccion: '' };

  protected readonly visibles = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    return this.lista().filter(
      (g) =>
        (this.filtro() === 'todas' || g.estado === this.filtro()) &&
        (!q || [this.numero(g), g.destinatario.nombre, g.destinatario.numero, g.llegada.direccion].some((t) => (t ?? '').toLowerCase().includes(q))),
    );
  });
  protected readonly certPorVencer = computed(() => {
    const v = this.conexion()?.certVence;
    return !!v && v <= new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  });

  // Datos frecuentes, tomados de las guías anteriores
  protected readonly direcciones = computed(() => {
    const m = new Map<string, Direccion>();
    for (const g of this.lista()) for (const d of [g.partida, g.llegada]) if (d?.direccion) m.set(d.ubigeo + d.direccion, d);
    const c = this.conexion();
    if (c?.partidaDireccion && c.partidaUbigeo) m.set(c.partidaUbigeo + c.partidaDireccion, { ubigeo: c.partidaUbigeo, direccion: c.partidaDireccion });
    return [...m.values()].slice(0, 100);
  });
  protected readonly conductores = computed(() => {
    const m = new Map<string, Guia['conductor']>();
    for (const g of this.lista()) if (g.conductor?.numero) m.set(g.conductor.numero, g.conductor);
    return [...m.values()];
  });
  protected readonly transportistas = computed(() => {
    const m = new Map<string, Guia['transportista']>();
    for (const g of this.lista()) if (g.transportista?.ruc) m.set(g.transportista.ruc, g.transportista);
    return [...m.values()];
  });

  // Formulario
  protected dialogo = false;
  protected editandoId: string | null = null;
  protected editandoNumero = '';
  protected terceroId = '';
  protected motivoBaja = '';
  protected f: DatosGuia = this.vacia();
  protected rel = { tipo: '', numero: '' };
  protected tra = { ruc: '', nombre: '', mtc: '' };
  protected veh = { placa: '' };
  protected con = { tipoDoc: '1', numero: '', nombres: '', apellidos: '', licencia: '' };

  async ngOnInit() {
    const editar = this.puedeEditar();
    const [l, c] = await Promise.all([
      this.api.listar().catch(() => []),
      editar ? this.api.conexion().catch(() => null) : Promise.resolve(null),
    ]);
    this.lista.set(l);
    this.conexion.set(c);
    this.cargando.set(false);
    if (!editar) return;
    // Las que quedaron en SUNAT se consultan solas
    for (const g of l.filter((x) => x.estado === 'pendiente').slice(0, 5)) {
      void this.api.consultar(g.id).then((n) => this.reemplazar(n), () => undefined);
    }
  }

  private async cargarAuxiliares() {
    if (!this.terceros().length) void this.finanzas.terceros().then((t) => this.terceros.set(t.filter((x) => x.activo)), () => undefined);
    if (!this.productos().length) void this.productosApi.listar().then((p) => this.productos.set(p.filter((x) => x.activo)), () => undefined);
  }

  private vacia(): DatosGuia {
    const c = this.conexion();
    return {
      serie: c?.serie || 'T001',
      fechaTraslado: hoyLima(),
      motivo: '01',
      motivoDetalle: '',
      modalidad: '02',
      vehiculoM1l: false,
      peso: 0,
      unidadPeso: 'KGM',
      bultos: null,
      destinatario: { tipoDoc: '6', numero: '', nombre: '' },
      partida: { ubigeo: c?.partidaUbigeo ?? '', direccion: c?.partidaDireccion ?? '', establecimiento: '' },
      llegada: { ubigeo: '', direccion: '', establecimiento: '' },
      items: [{ descripcion: '', cantidad: 1, unidad: 'NIU', codigo: '' }],
      observaciones: '',
    };
  }

  protected numero(g: Pick<Guia, 'serie' | 'numero'>) {
    return `${g.serie}-${String(g.numero).padStart(8, '0')}`;
  }
  protected fecha(f: string | null) {
    return f ? f.slice(0, 10).split('-').reverse().join('/') : '';
  }

  protected abrir(g: Guia) {
    this.elegida.set(g);
  }

  private reemplazar(g: Guia) {
    this.lista.update((l) => l.map((x) => (x.id === g.id ? g : x)));
    if (this.elegida()?.id === g.id) this.elegida.set(g);
  }

  private llenar(g: Guia | null) {
    this.f = g
      ? {
          ...structuredClone(this.vacia()),
          serie: g.serie,
          fechaTraslado: g.fechaTraslado < hoyLima() ? hoyLima() : g.fechaTraslado,
          motivo: g.motivo,
          motivoDetalle: g.motivoDetalle,
          modalidad: g.modalidad,
          vehiculoM1l: g.vehiculoM1l,
          peso: g.peso,
          unidadPeso: g.unidadPeso,
          bultos: g.bultos,
          destinatario: { ...g.destinatario },
          partida: { establecimiento: '', ...g.partida },
          llegada: { establecimiento: '', ...g.llegada },
          items: g.items.map((i) => ({ ...i })),
          observaciones: g.observaciones,
        }
      : this.vacia();
    this.rel = { tipo: g?.documentoRel.tipo ?? '', numero: g?.documentoRel.numero ?? '' };
    this.tra = { ruc: g?.transportista.ruc ?? '', nombre: g?.transportista.nombre ?? '', mtc: g?.transportista.mtc ?? '' };
    this.veh = { placa: g?.vehiculo.placa ?? '' };
    this.con = {
      tipoDoc: g?.conductor.tipoDoc ?? '1',
      numero: g?.conductor.numero ?? '',
      nombres: g?.conductor.nombres ?? '',
      apellidos: g?.conductor.apellidos ?? '',
      licencia: g?.conductor.licencia ?? '',
    };
    this.terceroId = '';
    this.error.set(null);
    void this.cargarAuxiliares();
    this.dialogo = true;
  }

  protected nueva() {
    this.editandoId = null;
    this.llenar(null);
  }
  protected editar(g: Guia) {
    this.editandoId = g.id;
    this.editandoNumero = this.numero(g);
    this.elegida.set(null);
    this.llenar(g);
  }
  protected duplicar(g: Guia) {
    this.editandoId = null;
    this.elegida.set(null);
    this.llenar(g);
    this.f.serie = this.conexion()?.serie || g.serie;
  }

  protected async cambioMotivo() {
    if (this.f.motivo === '04') {
      if (!this.empresaDatos.ruc) await this.cargarEmpresa();
      this.f.destinatario = { tipoDoc: '6', numero: this.empresaDatos.ruc, nombre: this.empresaDatos.razonSocial };
    }
  }

  protected usarTercero(id: string) {
    this.terceroId = id;
    const t = this.terceros().find((x) => x.id === id);
    if (!t) return;
    this.f.destinatario = { tipoDoc: TIPO_DOC[t.tipoDocumento] ?? '0', numero: t.numeroDocumento, nombre: t.razonSocial };
    if (t.direccion && !this.f.llegada.direccion) this.f.llegada.direccion = t.direccion;
  }

  protected completarUbigeo(d: Direccion) {
    const f = this.direcciones().find((x) => x.direccion === d.direccion);
    if (f && !d.ubigeo) d.ubigeo = f.ubigeo;
  }
  protected completarTransportista() {
    const t = this.transportistas().find((x) => x.ruc === this.tra.ruc);
    if (t) this.tra = { ruc: t.ruc ?? '', nombre: t.nombre ?? '', mtc: t.mtc ?? '' };
  }
  protected completarConductor() {
    const c = this.conductores().find((x) => x.numero === this.con.numero);
    if (c) this.con = { tipoDoc: c.tipoDoc ?? '1', numero: c.numero ?? '', nombres: c.nombres ?? '', apellidos: c.apellidos ?? '', licencia: c.licencia ?? '' };
  }
  protected completarProducto(it: DatosGuia['items'][number]) {
    const p = this.productos().find((x) => x.nombre === it.descripcion);
    if (p) {
      it.unidad = unidadSunat(p.unidad);
      it.codigo = p.sku;
    }
  }
  protected agregarItem() {
    this.f.items = [...this.f.items, { descripcion: '', cantidad: 1, unidad: 'NIU', codigo: '' }];
  }
  protected quitarItem(i: number) {
    this.f.items = this.f.items.filter((_, j) => j !== i);
  }

  private validar(): string | null {
    const f = this.f;
    if (!/^T[A-Z0-9]{3}$/.test(f.serie)) return 'La serie empieza con T y tiene 4 caracteres (ej. T001).';
    if (!f.fechaTraslado || f.fechaTraslado < hoyLima()) return 'La fecha de traslado es de hoy en adelante.';
    if (f.motivo === '13' && (f.motivoDetalle ?? '').trim().length < 3) return 'Describe el motivo del traslado.';
    if (this.rel.tipo && !/^[A-Z0-9]{1,4}-\d{1,8}$/.test(this.rel.numero.trim().toUpperCase())) return 'El documento relacionado va como SERIE-NÚMERO (ej. F001-123).';
    const d = f.destinatario;
    if (d.tipoDoc === '6' && !/^(10|15|17|20)\d{9}$/.test(d.numero)) return 'El RUC del destinatario tiene 11 dígitos.';
    if (d.tipoDoc === '1' && !/^\d{8}$/.test(d.numero)) return 'El DNI del destinatario tiene 8 dígitos.';
    if (!d.numero.trim() || d.nombre.trim().length < 2) return 'Completa los datos del destinatario.';
    for (const [n, p] of [['partida', f.partida], ['llegada', f.llegada]] as const) {
      if (!/^\d{6}$/.test(p.ubigeo)) return `El ubigeo de ${n} tiene 6 dígitos.`;
      if (p.direccion.trim().length < 3) return `Escribe la dirección de ${n}.`;
      if (f.motivo === '04' && !/^\d{4}$/.test(p.establecimiento ?? '')) return `Indica el código de establecimiento de ${n} (4 dígitos).`;
    }
    if (f.modalidad === '01') {
      if (!/^(10|15|17|20)\d{9}$/.test(this.tra.ruc) || this.tra.nombre.trim().length < 2) return 'Indica el RUC y la razón social del transportista.';
    } else if (!f.vehiculoM1l) {
      if (!/^[A-Z0-9]{5,8}$/.test(this.veh.placa.replace(/[\s-]/g, ''))) return 'Indica la placa del vehículo.';
      if (!this.con.numero || this.con.nombres.trim().length < 2 || this.con.apellidos.trim().length < 2) return 'Completa los datos del conductor.';
      if (!/^[A-Z0-9]{9,10}$/.test(this.con.licencia)) return 'La licencia de conducir tiene 9 o 10 caracteres.';
    }
    if (f.items.some((i) => i.descripcion.trim().length < 2 || !(Number(i.cantidad) > 0))) return 'Cada bien necesita descripción y cantidad mayor a cero.';
    if (!(Number(f.peso) > 0)) return 'Indica el peso bruto total.';
    return null;
  }

  protected async guardar() {
    const e = this.validar();
    this.error.set(e);
    if (e) return;
    const f = this.f;
    const datos: DatosGuia = {
      ...f,
      peso: Number(f.peso),
      bultos: f.bultos ? Number(f.bultos) : undefined,
      partida: { ...f.partida, establecimiento: f.motivo === '04' ? f.partida.establecimiento : undefined },
      llegada: { ...f.llegada, establecimiento: f.motivo === '04' ? f.llegada.establecimiento : undefined },
      motivoDetalle: f.motivo === '13' ? f.motivoDetalle : undefined,
      items: f.items.map((i) => ({ descripcion: i.descripcion.trim(), cantidad: Number(i.cantidad), unidad: i.unidad, codigo: i.codigo?.trim() || undefined })),
      documentoRel: this.rel.tipo ? { tipo: this.rel.tipo, numero: this.rel.numero.trim().toUpperCase() } : undefined,
      transportista: f.modalidad === '01' ? { ...this.tra, mtc: this.tra.mtc || undefined } : undefined,
      vehiculo: f.modalidad === '02' && !f.vehiculoM1l ? { placa: this.veh.placa.replace(/[\s-]/g, '') } : undefined,
      conductor: f.modalidad === '02' && !f.vehiculoM1l ? { ...this.con } : undefined,
      observaciones: f.observaciones?.trim() || undefined,
    };
    if (datos.bultos === undefined) delete datos.bultos;
    this.ocupado.set(true);
    try {
      const r = await this.api.guardar(this.editandoId, datos);
      this.dialogo = false;
      const g = await this.api.ver(r.id);
      this.lista.update((l) => [g, ...l.filter((x) => x.id !== g.id)]);
      this.elegida.set(g);
      this.aviso('success', `Guía ${this.numero(g)} guardada`, 'Revísala y emítela a SUNAT.');
    } catch (err) {
      this.error.set(mensajeError(err) ?? 'No se pudo guardar.');
    } finally {
      this.ocupado.set(false);
    }
  }

  protected emitir(g: Guia) {
    this.confirmacion.confirm({
      header: `Emitir ${this.numero(g)}`,
      message: 'Se firmará con el certificado de la empresa y se enviará a SUNAT. La guía tendrá validez legal; si luego no se usa, se da de baja en SUNAT Operaciones en Línea.',
      icon: 'pi pi-send',
      acceptLabel: 'Emitir',
      rejectLabel: 'Cancelar',
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.accion(async () => {
        const n = await this.api.emitir(g.id);
        this.reemplazar(n);
        if (n.estado === 'aceptada') this.aviso('success', 'Guía aceptada por SUNAT', this.numero(n));
        else if (n.estado === 'rechazada') this.aviso('error', 'SUNAT rechazó la guía', 'Revisa el mensaje, corrígela y vuelve a emitirla.');
        else this.aviso('info', 'Enviada a SUNAT', 'SUNAT aún la procesa; consulta en unos segundos.');
      }),
    });
  }

  protected consultar(g: Guia) {
    void this.accion(async () => {
      const n = await this.api.consultar(g.id);
      this.reemplazar(n);
      if (n.estado === 'pendiente') this.aviso('info', 'SUNAT aún la procesa', 'Vuelve a consultar en unos segundos.');
    });
  }

  protected eliminar(g: Guia) {
    this.confirmacion.confirm({
      header: `Eliminar ${this.numero(g)}`,
      message: 'El borrador se elimina. Si es el último de la serie, su número se reutiliza.',
      icon: 'pi pi-trash',
      acceptLabel: 'Sí, eliminar',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => void this.accion(async () => {
        await this.api.eliminar(g.id);
        this.lista.update((l) => l.filter((x) => x.id !== g.id));
        this.elegida.set(null);
      }),
    });
  }

  protected anular(g: Guia) {
    const motivo = this.motivoBaja.trim();
    if (motivo.length < 3) return this.aviso('warn', 'Escribe el motivo de la baja', 'La baja se hace en SUNAT Operaciones en Línea; aquí se registra para tu control.');
    void this.accion(async () => {
      await this.api.anular(g.id, motivo);
      this.motivoBaja = '';
      this.reemplazar(await this.api.ver(g.id));
    });
  }

  private async cargarEmpresa() {
    try {
      const e = await this.empresasApi.actual();
      this.empresaDatos = { razonSocial: e.razonSocial, ruc: e.ruc ?? '', direccion: e.direccion ?? '' };
    } catch {
      /* sin datos de empresa: el PDF sale igual */
    }
  }

  protected async pdf(g: Guia) {
    if (!this.empresaDatos.ruc) await this.cargarEmpresa();
    const { pdfGuia } = await import('../../services/guia-pdf');
    await pdfGuia({ guia: g, empresa: this.empresaDatos });
  }

  protected async descargar(g: Guia, tipo: 'xml' | 'cdr') {
    try {
      const a = await this.api.archivo(g.id, tipo);
      const ruc = this.empresaDatos.ruc || (await this.cargarEmpresa(), this.empresaDatos.ruc);
      const [blob, nombre] =
        tipo === 'xml'
          ? [new Blob([a.contenido], { type: 'application/xml' }), `${ruc}-09-${a.nombre}.xml`]
          : [new Blob([Uint8Array.from(atob(a.contenido), (c) => c.charCodeAt(0))], { type: 'application/zip' }), `R-${ruc}-09-${a.nombre}.zip`];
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
      // Puede haber cambiado (por ejemplo, el mensaje de error de SUNAT)
      const id = this.elegida()?.id;
      if (id) void this.api.ver(id).then((n) => this.reemplazar(n), () => undefined);
    } finally {
      this.ocupado.set(false);
    }
  }

  private aviso(severity: 'success' | 'info' | 'warn' | 'error', summary: string, detail: string) {
    this.avisos.add({ severity, summary, detail, life: 5000 });
  }
}
