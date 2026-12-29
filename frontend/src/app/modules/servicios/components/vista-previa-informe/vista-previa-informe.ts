import { Component, computed, input } from '@angular/core';

/** Una medición con su nombre y unidad ya resueltos. */
export interface PreviaMedicion {
  nombre: string;
  valor: number | null;
  unidad: string;
}
export interface PreviaFoto {
  etapa: string;
  url: string;
  nota: string;
}

/** Todo lo que la vista previa necesita del informe, ya resuelto por la pantalla del informe. */
export interface DatosPreviaInforme {
  empresaNombre: string;
  ruc: string | null;
  numero: string;
  informeNumero: string | null;
  fecha: string;
  tipoServicio: string;
  cliente: { nombre: string; doc: string; direccion: string } | null;
  equipo: { tipo: string; codigo: string; marca: string; modelo: string; serie: string; refrigerante: string; capacidad: string; ubicacion: string } | null;
  tecnicos: string[];
  reporteCliente: string;
  ats: { texto: string; cumple: boolean }[];
  mediciones: PreviaMedicion[];
  parametros: { nombre: string; valor: string }[];
  diagnostico: string;
  areas: { nombre: string; detalle: string }[];
  trabajos: string;
  repuestos: { descripcion: string; cantidad: number; unidad: string }[];
  gasCargadoKg: number | null;
  gasRecuperadoKg: number | null;
  cuadros: { titulo: string; columnas: string[]; filas: string[][] }[];
  fotos: PreviaFoto[];
  equipoOperativo: boolean | null;
  recomendaciones: string;
  firmaCliente: string | null;
  firmaNombre: string;
  firmaDni: string;
  tecnicoResponsable: string;
  anexos: { nombre: string; tipo: string }[];
}

const ETIQUETA_ETAPA: Record<string, string> = { antes: 'Antes', durante: 'Durante', despues: 'Después' };

/**
 * Vista previa en vivo del informe: muestra, en formato de documento formal (como el PDF/Word),
 * cómo va quedando mientras el técnico edita. No es editable: solo refleja los datos actuales.
 */
@Component({
  selector: 'app-vista-previa-informe',
  template: `
    @if (datos(); as d) {
      <article class="doc">
        <header class="doc-cab">
          <div class="doc-cab__izq">
            <strong class="doc-marca">{{ d.empresaNombre }}</strong>
            @if (d.ruc) { <span class="doc-ruc">RUC {{ d.ruc }}</span> }
          </div>
          <div class="doc-cab__der">
            <span class="doc-tipo">INFORME TÉCNICO DE SERVICIO</span>
            <span class="doc-num">{{ d.informeNumero ? 'N.° ' + d.informeNumero + ' · ' : '' }}{{ d.numero }}</span>
            <span class="doc-fecha">Fecha: {{ d.fecha }}</span>
          </div>
        </header>

        <h2 class="doc-h">1. Datos del servicio</h2>
        <table class="doc-datos">
          <tbody>
            <tr><th>Cliente</th><td>{{ d.cliente?.nombre || '—' }}@if (d.cliente?.doc) { <span class="doc-mut"> · {{ d.cliente?.doc }}</span> }</td></tr>
            <tr><th>Dirección</th><td>{{ d.cliente?.direccion || '—' }}</td></tr>
            <tr><th>Servicio</th><td>{{ d.tipoServicio }}</td></tr>
            @if (d.equipo; as eq) {
              <tr><th>Equipo</th><td>{{ eq.tipo }}@if (eq.codigo) { <span> · {{ eq.codigo }}</span> } @if (eq.marca || eq.modelo) { <span class="doc-mut"> · {{ eq.marca }} {{ eq.modelo }}</span> }</td></tr>
              <tr><th>Serie / refrig.</th><td>{{ eq.serie || '—' }}<span class="doc-mut"> · {{ eq.refrigerante || 's/d' }}{{ eq.capacidad ? ' · ' + eq.capacidad : '' }}</span></td></tr>
              @if (eq.ubicacion) { <tr><th>Ubicación</th><td>{{ eq.ubicacion }}</td></tr> }
            }
            <tr><th>Técnicos</th><td>{{ d.tecnicos.length ? d.tecnicos.join(', ') : '—' }}</td></tr>
            <tr><th>Reporte del cliente</th><td>{{ d.reporteCliente || '—' }}</td></tr>
          </tbody>
        </table>

        <h2 class="doc-h">2. Análisis de Trabajo Seguro (ATS)</h2>
        <table class="doc-tabla ats">
          <thead><tr><th>Verificación</th><th class="c">Cumple</th></tr></thead>
          <tbody>
            @for (a of d.ats; track $index) {
              <tr><td>{{ a.texto }}</td><td class="c" [class.si]="a.cumple" [class.no]="!a.cumple">{{ a.cumple ? 'Sí' : 'No' }}</td></tr>
            }
          </tbody>
        </table>

        <h2 class="doc-h">3. Diagnóstico y mediciones</h2>
        @if (medicionesConValor().length) {
          <table class="doc-tabla">
            <thead><tr><th>Parámetro</th><th class="c">Valor</th></tr></thead>
            <tbody>
              @for (m of medicionesConValor(); track $index) {
                <tr><td>{{ m.nombre }}</td><td class="c">{{ m.valor }} {{ m.unidad }}</td></tr>
              }
            </tbody>
          </table>
        } @else {
          <p class="doc-pend">Sin mediciones registradas.</p>
        }
        @if (d.parametros.length) {
          <h3 class="doc-sh">Parámetros de operación (calculados)</h3>
          <table class="doc-tabla">
            <tbody>
              @for (p of d.parametros; track $index) {
                <tr><td>{{ p.nombre }}</td><td class="c">{{ p.valor }}</td></tr>
              }
            </tbody>
          </table>
        }
        <h3 class="doc-sh">Diagnóstico</h3>
        @if (d.diagnostico.trim()) {
          @for (l of lineas(d.diagnostico); track $index) { <p class="doc-p">{{ l }}</p> }
        } @else { <p class="doc-pend">Pendiente de redactar.</p> }

        <h2 class="doc-h">4. Trabajos realizados</h2>
        @for (a of d.areas; track $index) {
          @if (a.nombre.trim() || a.detalle.trim()) {
            <h3 class="doc-sh">{{ a.nombre.trim() || 'Área' }}</h3>
            @for (l of lineas(a.detalle); track $index) { <p class="doc-p">{{ l }}</p> }
          }
        }
        @if (d.trabajos.trim()) {
          <h3 class="doc-sh">Notas generales</h3>
          @for (l of lineas(d.trabajos); track $index) { <p class="doc-p">{{ l }}</p> }
        }
        @if (!tieneTrabajos()) { <p class="doc-pend">Aún no se describen trabajos.</p> }

        @if (d.repuestos.length) {
          <h3 class="doc-sh">Repuestos y materiales</h3>
          <table class="doc-tabla">
            <tbody>
              @for (r of d.repuestos; track $index) {
                <tr><td>{{ r.descripcion }}</td><td class="c">{{ r.cantidad }} {{ r.unidad }}</td></tr>
              }
            </tbody>
          </table>
        }
        @if (d.gasCargadoKg !== null || d.gasRecuperadoKg !== null) {
          <p class="doc-p doc-gas">
            @if (d.gasCargadoKg !== null) { <span>Refrigerante cargado: <strong>{{ d.gasCargadoKg }} kg</strong></span> }
            @if (d.gasRecuperadoKg !== null) { <span>Recuperado: <strong>{{ d.gasRecuperadoKg }} kg</strong></span> }
          </p>
        }
        @for (c of d.cuadros; track $index) {
          <h3 class="doc-sh">{{ c.titulo.trim() || 'Cuadro técnico' }}</h3>
          <div class="doc-scroll">
            <table class="doc-tabla">
              <thead><tr>@for (col of c.columnas; track $index) { <th>{{ col }}</th> }</tr></thead>
              <tbody>
                @for (fila of c.filas; track $index) {
                  <tr>@for (celda of fila; track $index) { <td>{{ celda }}</td> }</tr>
                }
              </tbody>
            </table>
          </div>
        }

        @if (d.fotos.length) {
          <h2 class="doc-h">5. Registro fotográfico</h2>
          <div class="doc-fotos">
            @for (f of d.fotos; track $index) {
              <figure class="doc-foto">
                <img [src]="f.url" [alt]="f.nota || 'Foto del servicio'" loading="lazy" />
                <figcaption>{{ etiquetaEtapa(f.etapa) }}{{ f.nota ? ' · ' + f.nota : '' }}</figcaption>
              </figure>
            }
          </div>
        }

        <h2 class="doc-h">{{ d.fotos.length ? 6 : 5 }}. Recomendaciones y conformidad</h2>
        @if (d.equipoOperativo !== null) {
          <p class="doc-estado" [class.ok]="d.equipoOperativo" [class.mal]="!d.equipoOperativo">
            {{ d.equipoOperativo ? 'El equipo queda OPERATIVO.' : 'El equipo queda INOPERATIVO.' }}
          </p>
        }
        <h3 class="doc-sh">Recomendaciones al cliente</h3>
        @if (d.recomendaciones.trim()) {
          @for (l of lineas(d.recomendaciones); track $index) { <p class="doc-p">{{ l }}</p> }
        } @else { <p class="doc-pend">Sin recomendaciones.</p> }

        <div class="doc-firmas">
          <div class="doc-firma">
            <div class="doc-firma__linea"></div>
            <strong>{{ d.tecnicoResponsable || 'Técnico responsable' }}</strong>
            <small>Técnico responsable · COLD WORK</small>
          </div>
          <div class="doc-firma">
            @if (d.firmaCliente) { <img class="doc-firma__img" [src]="d.firmaCliente" alt="Firma del cliente" /> } @else { <div class="doc-firma__linea"></div> }
            <strong>{{ d.firmaNombre || 'Cliente' }}</strong>
            <small>Conformidad del cliente{{ d.firmaDni ? ' · DNI ' + d.firmaDni : '' }}</small>
          </div>
        </div>

        @if (d.anexos.length) {
          <h2 class="doc-h">Anexos</h2>
          <ul class="doc-anexos">
            @for (a of d.anexos; track $index) {
              <li>ANEXO · {{ a.nombre }} <span class="doc-mut">({{ a.tipo === 'pdf' ? 'PDF' : 'Imagen' }})</span></li>
            }
          </ul>
        }
      </article>
    }
  `,
  styles: `
    :host { display: block; }
    .doc {
      background: #fff; color: #1a1a1a; font-family: Arial, Helvetica, sans-serif; font-size: 11px; line-height: 1.5;
      padding: 1.4rem 1.6rem; border: 1px solid #d6d9de; border-radius: 4px; box-shadow: 0 1px 4px rgba(0,0,0,.06);
    }
    .doc-cab { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; border-bottom: 1.5px solid #1a1a1a; padding-bottom: 0.6rem; margin-bottom: 0.9rem; }
    .doc-marca { display: block; color: #1a1a1a; font-size: 15px; font-weight: 700; letter-spacing: .02em; }
    .doc-ruc { color: #555; font-size: 10px; }
    .doc-cab__der { text-align: right; display: grid; gap: 1px; }
    .doc-tipo { font-weight: 700; font-size: 10px; letter-spacing: .03em; }
    .doc-num { font-weight: 700; color: #1a1a1a; }
    .doc-fecha { color: #555; font-size: 10px; }
    .doc-h { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .02em; color: #1a1a1a; margin: 1.1rem 0 .45rem; padding-bottom: .18rem; border-bottom: 1px solid #c2c8d0; }
    .doc-sh { font-size: 10.5px; font-weight: 700; color: #243242; margin: .7rem 0 .25rem; }
    .doc-p { margin: 0 0 .3rem; white-space: pre-wrap; }
    .doc-gas { display: flex; gap: 1.2rem; flex-wrap: wrap; }
    .doc-pend { margin: 0 0 .3rem; color: #9099a3; font-style: italic; }
    .doc-mut { color: #666; }
    .doc-datos { width: 100%; border-collapse: collapse; }
    .doc-datos th { text-align: left; width: 34%; color: #555; font-weight: 600; vertical-align: top; padding: .18rem .5rem .18rem 0; }
    .doc-datos td { padding: .18rem 0; vertical-align: top; }
    .doc-tabla { width: 100%; border-collapse: collapse; margin: .2rem 0 .5rem; }
    .doc-tabla th, .doc-tabla td { border: 1px solid #c9ced6; padding: .22rem .4rem; text-align: left; vertical-align: top; }
    .doc-tabla thead th { background: #eef2f7; font-weight: 700; font-size: 10px; }
    .doc-tabla .c { text-align: center; white-space: nowrap; }
    .ats .c.si { color: #15803d; font-weight: 700; }
    .ats .c.no { color: #b45309; }
    .doc-scroll { overflow-x: auto; }
    .doc-estado { font-weight: 700; margin: .2rem 0 .5rem; }
    .doc-estado.ok { color: #15803d; }
    .doc-estado.mal { color: #b91c1c; }
    .doc-fotos { display: grid; grid-template-columns: repeat(auto-fill, minmax(90px, 1fr)); gap: .5rem; }
    .doc-foto { margin: 0; }
    .doc-foto img { width: 100%; height: 72px; object-fit: cover; border: 1px solid #c9ced6; border-radius: 2px; }
    .doc-foto figcaption { font-size: 9px; color: #555; margin-top: 2px; }
    .doc-firmas { display: grid; grid-template-columns: 1fr 1fr; gap: 1.4rem; margin-top: 1.6rem; }
    .doc-firma { text-align: center; }
    .doc-firma__linea { height: 34px; border-bottom: 1px solid #1a1a1a; margin-bottom: .25rem; }
    .doc-firma__img { height: 44px; object-fit: contain; display: block; margin: 0 auto .1rem; }
    .doc-firma strong { display: block; font-size: 10.5px; }
    .doc-firma small { color: #555; font-size: 9px; }
    .doc-anexos { margin: .2rem 0; padding-left: 1.1rem; }
    .doc-anexos li { margin-bottom: .2rem; }
  `,
})
export class VistaPreviaInforme {
  readonly datos = input.required<DatosPreviaInforme>();

  protected readonly medicionesConValor = computed(() => this.datos().mediciones.filter((m) => m.valor !== null));
  protected readonly tieneTrabajos = computed(() => {
    const d = this.datos();
    return d.areas.some((a) => a.nombre.trim() || a.detalle.trim()) || !!d.trabajos.trim();
  });

  protected lineas(texto: string): string[] {
    return texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  }
  protected etiquetaEtapa(etapa: string): string {
    return ETIQUETA_ETAPA[etapa] ?? etapa;
  }
}
