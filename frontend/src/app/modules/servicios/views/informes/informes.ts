import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { ESTADOS_ORDEN, TIPOS_SERVICIO } from '../../data/catalogos';
import type { EstadoOrden, OrdenTrabajo } from '../../models/servicios.model';
import { ExpedientesStore } from '../../services/expedientes-store.service';
import { FotosService } from '../../services/fotos.service';
import { construirDatosInforme } from '../../services/informe-datos';
import { ServiciosStore } from '../../services/servicios-store.service';

/**
 * Lista central de informes técnicos. Cada orden de trabajo genera un informe;
 * aquí se ven todos juntos, se buscan y se descargan en PDF o Word sin entrar uno por uno.
 */
@Component({
  selector: 'app-informes',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="lg-toolbar">
      <label class="lg-buscar">
        <i class="pi pi-search"></i>
        <input type="text" placeholder="Buscar por N.°, cliente, equipo o marca" [ngModel]="texto()" (ngModelChange)="texto.set($event)" aria-label="Buscar informes" />
      </label>
      <span class="espacio"></span>
      <select class="filtro" [ngModel]="filtroEstado()" (ngModelChange)="filtroEstado.set($event)" aria-label="Filtrar por estado">
        <option value="">Todos los estados</option>
        @for (e of estadosLista; track e.valor) { <option [value]="e.valor">{{ e.nombre }}</option> }
      </select>
    </div>

    <section class="lg-card lg-scroll">
      <table class="lg-tabla">
        <thead>
          <tr><th>N.° / OT</th><th>Cliente</th><th>Equipo</th><th>Servicio</th><th>Fecha</th><th>Estado</th><th class="acc-col">Informe</th></tr>
        </thead>
        <tbody>
          @for (o of visibles(); track o.id) {
            <tr>
              <td>
                <strong class="lg-mono">{{ o.informeNumero ?? o.numero }}</strong>
                @if (o.informeNumero) { <small class="sub">{{ o.numero }}</small> }
              </td>
              <td>{{ sim.cliente(o.clienteId)?.razonSocial ?? '—' }}</td>
              <td>
                @if (sim.equipo(o.equipoId); as eq) {
                  <strong class="lg-mono">{{ eq.codigo }}</strong><small class="sub">{{ eq.marca }} {{ eq.modelo }}</small>
                } @else { — }
              </td>
              <td>{{ tipos[o.tipo].nombre }}</td>
              <td>{{ fechaPe(o.fecha) }}</td>
              <td><span class="lg-chip" [class]="estados[o.estado].clase">{{ estados[o.estado].nombre }}</span></td>
              <td class="acc-col">
                <a class="ic" [routerLink]="['/servicios/ordenes', o.id]" title="Abrir informe" aria-label="Abrir informe"><i class="pi pi-pencil"></i></a>
                <button type="button" class="ic" (click)="descargar(o, 'pdf')" [disabled]="cargando(o.id, 'pdf')" title="Descargar PDF" aria-label="Descargar PDF">
                  <i [class]="cargando(o.id, 'pdf') ? 'pi pi-spin pi-spinner' : 'pi pi-file-pdf'"></i>
                </button>
                <button type="button" class="ic" (click)="descargar(o, 'word')" [disabled]="cargando(o.id, 'word')" title="Descargar Word" aria-label="Descargar Word">
                  <i [class]="cargando(o.id, 'word') ? 'pi pi-spin pi-spinner' : 'pi pi-file-word'"></i>
                </button>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="vacio">No hay informes todavía. Crea una orden de trabajo para empezar.</td></tr>
          }
        </tbody>
      </table>
    </section>
  `,
  styles: `
    .espacio { flex: 1; }
    .filtro { padding: 0.5rem 0.6rem; border: 1px solid var(--lg-line); border-radius: 0.55rem; font: inherit; font-size: 0.88rem; background: #fff; }
    .sub { display: block; font-size: 0.75rem; color: var(--lg-muted); }
    .acc-col { white-space: nowrap; text-align: right; }
    .ic { display: inline-flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; margin-left: 0.25rem; border: 1px solid var(--lg-line); border-radius: 0.5rem; background: #fff; color: var(--lg-ink, #1f2937); cursor: pointer; text-decoration: none; }
    .ic:hover { background: #f1f5f9; }
    .ic:disabled { opacity: 0.6; cursor: default; }
    .vacio { color: var(--lg-muted); font-style: italic; text-align: center; padding: 1.5rem; }
  `,
})
export class Informes {
  protected readonly sim = inject(ServiciosStore);
  private readonly empresa = inject(EmpresaActualService);
  private readonly fotos = inject(FotosService);
  private readonly expedientes = inject(ExpedientesStore);
  private readonly avisos = inject(MessageService);
  protected readonly estados = ESTADOS_ORDEN;
  protected readonly tipos = TIPOS_SERVICIO;
  protected readonly texto = signal('');
  protected readonly filtroEstado = signal<'' | EstadoOrden>('');
  protected readonly generando = signal<string | null>(null);

  protected readonly estadosLista = (Object.keys(ESTADOS_ORDEN) as EstadoOrden[]).map((valor) => ({ valor, nombre: ESTADOS_ORDEN[valor].nombre }));

  protected readonly visibles = computed(() => {
    const t = this.texto().trim().toLowerCase();
    const est = this.filtroEstado();
    return this.sim
      .ordenes()
      .filter((o) => !est || o.estado === est)
      .filter((o) => {
        if (!t) return true;
        const cli = this.sim.cliente(o.clienteId)?.razonSocial ?? '';
        const eq = this.sim.equipo(o.equipoId);
        return `${o.informeNumero ?? ''} ${o.numero} ${cli} ${eq?.codigo ?? ''} ${eq?.marca ?? ''} ${eq?.modelo ?? ''}`.toLowerCase().includes(t);
      })
      .slice()
      .sort((a, b) => `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`));
  });

  protected fechaPe(iso: string) {
    return iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—';
  }

  protected cargando(id: string, tipo: 'pdf' | 'word') {
    return this.generando() === `${id}-${tipo}`;
  }

  /** Genera y descarga el informe (PDF o Word) de una orden sin entrar al detalle. */
  protected async descargar(o: OrdenTrabajo, tipo: 'pdf' | 'word') {
    this.generando.set(`${o.id}-${tipo}`);
    try {
      const d = await construirDatosInforme(o, { sim: this.sim, empresa: this.empresa, fotos: this.fotos, expedientes: this.expedientes });
      if (tipo === 'pdf') {
        const { descargarInformePdf } = await import('../../services/informe-pdf');
        await descargarInformePdf(d);
      } else {
        const { descargarInformeDocx } = await import('../../services/informe-docx');
        await descargarInformeDocx(d);
      }
    } catch {
      this.avisos.add({ severity: 'error', summary: `No se pudo generar el ${tipo === 'pdf' ? 'PDF' : 'Word'}`, life: 4000 });
    } finally {
      this.generando.set(null);
    }
  }
}
