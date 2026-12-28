import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { duracion, MarcarHoy } from '../../../personal/components/marcar-hoy/marcar-hoy';
import { AsistenciaStore } from '../../../personal/services/asistencia-store.service';
import { aMinutos, resumenDia } from '../../../personal/utils/horas';
import { GraficoMeses } from '../../components/grafico-meses/grafico-meses';
import { textoAntiguedad } from '../../models/antiguedad';
import { pedidoDe } from '../../models/avisos';
import { nivelStock, TIPOS_PRODUCTO, type TipoProducto } from '../../models/logistica.model';
import { seguimiento } from '../../models/plazos';
import { estadoStock, masSalen, porMes, resumenOrdenes } from '../../models/tablero';
import { DineroPipe } from '../../pipes/dinero.pipe';
import { LogisticaStore } from '../../services/logistica-store.service';
import { LogisticaVivo } from '../../services/logistica-vivo.service';

/** Radio y perímetro de la dona. */
const RADIO = 54;
const VUELTA = 2 * Math.PI * RADIO;

/** Dashboard de Logística: resumen, asistencia, stock, movimientos y lo que falta recibir o pedir. */
@Component({
  selector: 'app-tablero-logistica',
  imports: [DatePipe, RouterLink, DineroPipe, GraficoMeses, MarcarHoy],
  templateUrl: './tablero.html',
  styleUrl: './tablero.scss',
  host: { '(document:click)': 'menu.set(null)', '(document:keydown.escape)': 'menu.set(null)' },
})
export class Tablero implements OnInit {
  protected readonly store = inject(LogisticaStore);
  protected readonly vivo = inject(LogisticaVivo);
  protected readonly asistencia = inject(AsistenciaStore);

  protected readonly ahora = signal(new Date());
  protected readonly radio = RADIO;
  protected readonly textoAntiguedad = textoAntiguedad;
  protected readonly agrupar = signal<'tipo' | 'almacen'>('tipo');
  /** Menú abierto en el resumen. */
  protected readonly menu = signal<'mas' | 'llegada' | null>(null);

  protected readonly listo = computed(() => this.vivo.listo() && !this.store.cargando());
  protected readonly valor = computed(() =>
    this.store.productosActivos().reduce((t, p) => t + p.valorizado, 0),
  );
  protected readonly ordenes = computed(() => resumenOrdenes(this.vivo.ordenes(), this.vivo.hoy()));
  protected readonly stock = computed(() => estadoStock(this.store.productosActivos()));

  protected readonly dona = computed(() => {
    const e = this.stock();
    const total = e.normal + e.porAgotarse + e.agotado;
    let inicio = 0;
    const partes = [
      { nombre: 'Normal', n: e.normal, clase: 'normal', nivel: 'ok' },
      { nombre: 'Por agotarse', n: e.porAgotarse, clase: 'poco', nivel: 'reponer' },
      { nombre: 'Agotado', n: e.agotado, clase: 'nada', nivel: 'agotado' },
    ].map((p) => {
      const largo = total ? (p.n / total) * VUELTA : 0;
      const parte = {
        ...p,
        trazo: `${Math.max(largo - 3, p.n ? 2 : 0)} ${VUELTA}`,
        desfase: -inicio,
      };
      inicio += largo;
      return parte;
    });
    return { partes, porcentaje: total ? Math.round((e.normal / total) * 100) : 0, total };
  });

  protected readonly masSalen = computed(() => {
    const l = masSalen(this.vivo.salidas(), this.vivo.hoy());
    return l.map((p) => ({ ...p, ancho: Math.max((p.valor / l[0].valor) * 100, 1.5) }));
  });
  protected readonly meses = computed(() =>
    porMes(this.vivo.llegadas(), this.vivo.salidas(), this.vivo.hoy()),
  );

  /** Compras que faltan recibir, la más próxima o atrasada primero. */
  protected readonly porLlegar = computed(() =>
    this.vivo
      .ordenes()
      .filter((o) => o.estado === 'enviada' || o.estado === 'parcial')
      .map((o) => {
        const s = seguimiento(o, this.vivo.hoy());
        return { o, texto: s.textoLlegada, atrasada: s.llegada === 'atrasada' };
      })
      .sort((a, b) => (a.o.entregaHasta ?? '9999').localeCompare(b.o.entregaHasta ?? '9999'))
      .slice(0, 6),
  );

  /** Lo que está en el mínimo o menos, lo más urgente primero. */
  protected readonly porReponer = computed(() =>
    this.store
      .productosActivos()
      .filter((p) => ['agotado', 'critico'].includes(nivelStock(p.stockTotal, p.stockMinimo)))
      .sort((a, b) => a.stockTotal / a.stockMinimo - b.stockTotal / b.stockMinimo)
      .slice(0, 6)
      .map((p) => {
        const orden = pedidoDe(p.id, this.vivo.ordenes());
        return {
          p,
          orden,
          compra: !orden
            ? 'Sin pedir'
            : orden.estado === 'borrador'
              ? 'Pedido sin enviar'
              : seguimiento(orden, this.vivo.hoy()).textoLlegada,
        };
      }),
  );

  protected readonly antiguos = computed(() => this.store.antiguos().slice(0, 4));
  protected readonly valorAntiguo = computed(() =>
    this.store.antiguos().reduce((t, x) => t + x.antiguedad.valorAntiguo, 0),
  );

  protected readonly dinero = computed(() => {
    const filas =
      this.agrupar() === 'almacen'
        ? this.store
            .almacenesActivos()
            .map((a) => ({ nombre: a.nombre, valor: a.valorizado, nota: `${a.productos} productos` }))
        : (Object.keys(TIPOS_PRODUCTO) as TipoProducto[]).map((t) => ({
            nombre: TIPOS_PRODUCTO[t].nombre,
            valor: this.store
              .productosActivos()
              .filter((p) => p.tipo === t)
              .reduce((s, p) => s + p.valorizado, 0),
            nota: '',
          }));
    const total = filas.reduce((t, f) => t + f.valor, 0) || 1;
    return filas
      .filter((f) => f.valor > 0)
      .sort((a, b) => b.valor - a.valor)
      .map((f) => ({ ...f, parte: Math.round((f.valor / total) * 100) }));
  });

  protected readonly actividad = computed(() =>
    [
      ...this.vivo.llegadas().map((l) => ({
        id: l.id,
        entra: true,
        codigo: l.codigo,
        titulo: l.proveedor?.razonSocial ?? 'Ingreso directo',
        detalle: `a ${l.almacen.nombre}`,
        fecha: l.fecha,
        total: l.total,
      })),
      ...this.vivo.salidas().map((s) => ({
        id: s.id,
        entra: false,
        codigo: s.codigo,
        titulo: s.destino || s.almacenDestino?.nombre || s.responsable || 'Salida',
        detalle: `de ${s.almacen.nombre}`,
        fecha: s.fecha,
        total: s.total,
      })),
    ]
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .slice(0, 5),
  );

  /** Dinero entregado que todavía no se sustenta con gastos. */
  protected readonly porRendir = computed(() =>
    this.vivo
      .rendiciones()
      .filter((r) => (r.estado === 'abierta' || r.estado === 'observada') && r.moneda === 'PEN')
      .reduce((t, r) => t + Math.max(0, r.saldo), 0),
  );

  protected readonly jornada = computed(() => {
    const m = this.asistencia.marcaDe(this.asistencia.yoId());
    const a = this.ahora();
    if (m?.salida) {
      return {
        grande: duracion(resumenDia(m, this.asistencia.horario()).trabajados),
        texto: 'Jornada completa',
      };
    }
    const hora = a.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (!m?.entrada) return { grande: hora, texto: 'Aún no marcas tu entrada' };
    const lleva = a.getHours() * 60 + a.getMinutes() - aMinutos(m.entrada);
    return { grande: hora, texto: `Entraste hace ${duracion(lleva)}` };
  });

  constructor() {
    const id = setInterval(() => this.ahora.set(new Date()), 10_000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }

  ngOnInit() {
    // Al volver al Inicio, los números reflejan lo que se acaba de registrar
    if (this.vivo.listo()) void this.vivo.recargar();
  }

  protected alternarMenu(m: 'mas' | 'llegada', ev: Event) {
    ev.stopPropagation();
    this.menu.update((a) => (a === m ? null : m));
  }
}
