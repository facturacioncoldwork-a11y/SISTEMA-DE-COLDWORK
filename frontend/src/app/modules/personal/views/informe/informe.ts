import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { mensajeError } from '../../../../core/api/errores';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { MESES, nombrePeriodo, Periodo, rangoPeriodo } from '../../../../shared/components/periodo/periodo';
import { hoy } from '../../../finanzas/utils/calculos';
import { descargarCsv } from '../../../finanzas/utils/csv';
import { iniciales, JUSTIFICACIONES } from '../../../logistica/models/asistencia-equipo';
import { DatosEmpresa } from '../../../servicios/services/datos-empresa.service';
import type { Ausencia, Comision, Marca } from '../../models/personal.model';
import { AsistenciaApi } from '../../services/asistencia-api.service';
import { AsistenciaStore } from '../../services/asistencia-store.service';
import { feriado } from '../../utils/feriados';
import { aHoras } from '../../utils/horas';
import {
  diasPorPersona,
  fechasEntre,
  MINIMO_DIAS,
  NIVELES,
  nivelDe,
  ordenar,
  porciento,
  resumir,
  type DiaInforme,
  type EstadoInforme,
  type PersonaInforme,
} from '../../utils/informe-asistencia';

const LETRA: Record<EstadoInforme, string> = { puntual: 'A', tarde: 'T', falta: 'F', justificado: 'J', comision: 'C', pendiente: 'P', libre: '', nada: '' };
const NOMBRE: Record<EstadoInforme, string> = {
  puntual: 'A tiempo',
  tarde: 'Tarde',
  falta: 'Falta',
  justificado: 'Justificado',
  comision: 'Comisión / fuera de oficina',
  pendiente: 'Por aprobar',
  libre: 'Descanso o feriado',
  nada: 'Sin registro',
};

/**
 * Informe general de asistencia: cómo estuvo todo el personal en un mes o en el año,
 * quién faltó o llegó tarde cada día y quiénes son los más puntuales.
 * Solo lo abre quien gestiona Personal (la base de datos exige lo mismo).
 */
@Component({
  selector: 'app-informe-asistencia',
  imports: [RouterLink, Periodo],
  templateUrl: './informe.html',
  styleUrl: './informe.scss',
})
export class InformeAsistencia {
  private readonly api = inject(AsistenciaApi);
  protected readonly asis = inject(AsistenciaStore);
  private readonly datos = inject(DatosEmpresa);
  private readonly empresa = inject(EmpresaActualService);
  private readonly avisos = inject(MessageService);

  protected readonly anio = signal(new Date().getFullYear());
  protected readonly mes = signal(new Date().getMonth() + 1);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly marcas = signal<Marca[]>([]);
  private readonly ausencias = signal<Ausencia[]>([]);
  private readonly comisiones = signal<Comision[]>([]);
  private readonly diaElegido = signal<string | null>(null);
  protected readonly persona = signal<string | null>(null);
  protected readonly generando = signal(false);

  protected readonly minimo = MINIMO_DIAS;
  protected readonly niveles = NIVELES;
  protected readonly nombres = NOMBRE;
  protected readonly letra = LETRA;
  protected readonly leyenda: EstadoInforme[] = ['puntual', 'tarde', 'falta', 'justificado', 'comision', 'pendiente', 'libre'];
  protected readonly porciento = porciento;
  protected readonly aHoras = aHoras;
  protected readonly iniciales = iniciales;
  protected readonly nivelDe = nivelDe;
  protected readonly feriado = feriado;

  protected readonly titulo = computed(() => nombrePeriodo(this.anio(), this.mes()));
  private readonly rango = computed(() => rangoPeriodo(this.anio(), this.mes()));
  private readonly conMarca = computed(() => new Set(this.marcas().map((m) => m.trabajadorId)));

  /** Personal con marcas (sin el dueño, que no tiene control de asistencia), incluido quien ya salió. */
  private readonly personas = computed<PersonaInforme[]>(() =>
    this.datos
      .miembros()
      .filter((m) => m.rol !== 'dueno' && this.conMarca().has(m.usuarioId))
      .map((m) => ({
        id: m.usuarioId,
        nombre: m.nombre || 'Sin nombre',
        cargo: !m.activo
          ? 'Ya no trabaja aquí'
          : m.areas.includes('tecnica')
            ? 'Área técnica'
            : m.areas.includes('logistica')
              ? 'Almacén y logística'
              : 'Personal',
        activo: m.activo,
      })),
  );

  /** Personal activo que todavía no ha marcado nunca: se avisa, no se le ponen faltas. */
  protected readonly sinMarcas = computed(() =>
    this.datos
      .activos()
      .filter((m) => m.rol !== 'dueno' && !this.conMarca().has(m.usuarioId))
      .map((m) => m.nombre || 'Sin nombre'),
  );

  /** Todos los días del año de cada persona (se calcula una vez; el mes y el año salen de aquí). */
  private readonly delAnio = computed(() => {
    const d = new Date();
    return diasPorPersona(this.personas(), this.marcas(), this.ausencias(), this.comisiones(), `${this.anio()}-01-01`, `${this.anio()}-12-31`, {
      horario: this.asis.horario(),
      hoy: hoy(),
      ahoraMin: d.getHours() * 60 + d.getMinutes(),
      sabado: this.asis.sabado(),
    });
  });

  protected readonly filas = computed(() => {
    const { desde, hasta } = this.rango();
    return ordenar(
      this.personas()
        .map((p) => {
          const dias = (this.delAnio().get(p.id) ?? []).filter((d) => d.fecha >= desde && d.fecha <= hasta);
          return { ...p, dias, r: resumir(dias) };
        })
        .filter((f) => f.dias.some((d) => d.estado !== 'nada')),
    );
  });

  /** Los tres primeros puestos (pueden ser más personas si hay empate). */
  protected readonly podio = computed(() =>
    this.filas()
      .filter((f) => f.puesto !== null && f.puesto <= 3 && (f.r.puntualidad ?? 0) > 0)
      .slice(0, 6),
  );

  protected readonly total = computed(() => resumir(this.filas().flatMap((f) => f.dias)));

  protected readonly fechas = computed(() => (this.mes() ? fechasEntre(this.rango().desde, this.rango().hasta) : []));

  /** Vista del año: una columna por mes. */
  protected readonly columnasMes = computed(() => {
    const ahora = new Date();
    const ultimo = this.anio() === ahora.getFullYear() ? ahora.getMonth() + 1 : 12;
    return MESES.slice(0, ultimo).map((nombre, i) => ({
      n: i + 1,
      corto: nombre.slice(0, 3),
      prefijo: `${this.anio()}-${String(i + 1).padStart(2, '0')}`,
    }));
  });

  protected mesDe(f: { dias: DiaInforme[] }, prefijo: string) {
    return resumir(f.dias.filter((d) => d.fecha.startsWith(prefijo)));
  }

  /** Día que se ve en detalle: el elegido o el último con registros del mes. */
  protected readonly dia = computed(() => {
    const { desde, hasta } = this.rango();
    const elegido = this.diaElegido();
    if (elegido && elegido >= desde && elegido <= hasta) return elegido;
    const conDatos = this.filas().flatMap((f) =>
      f.dias.filter((d) => d.estado !== 'nada' && d.estado !== 'libre').map((d) => d.fecha),
    );
    return conDatos.reduce((m, f) => (f > m ? f : m), '') || null;
  });

  protected readonly delDia = computed(() => {
    const fecha = this.dia();
    const con = (e: EstadoInforme) =>
      this.filas().flatMap((f) => {
        const d = f.dias.find((x) => x.fecha === fecha && x.estado === e);
        return d ? [{ id: f.id, nombre: f.nombre, d }] : [];
      });
    return {
      faltas: con('falta'),
      tarde: con('tarde'),
      justificados: con('justificado'),
      comisiones: con('comision'),
      pendientes: con('pendiente'),
      puntuales: con('puntual'),
    };
  });

  /** Fechas de una persona con algo que contar. */
  protected readonly novedades = computed(() => {
    const f = this.filas().find((x) => x.id === this.persona());
    return (f?.dias ?? []).filter((d) => ['tarde', 'falta', 'justificado', 'comision', 'pendiente'].includes(d.estado)).reverse();
  });

  constructor() {
    effect(() => {
      const id = this.empresa.id();
      const anio = this.anio();
      if (id) untracked(() => void this.cargar(id, anio));
    });
  }

  private pedido = 0;

  protected recargar() {
    const id = this.empresa.id();
    if (id) void this.cargar(id, this.anio());
  }

  /**
   * Trae el año por trimestres (la API acepta 3 meses por consulta) más diciembre anterior, para
   * saber quién ya trabajaba. Si una parte falla no se muestra nada: un total a medias engaña.
   */
  private async cargar(empresaId: string, anio: number) {
    const turno = ++this.pedido;
    this.cargando.set(true);
    this.error.set(null);
    this.marcas.set([]);
    this.ausencias.set([]);
    this.comisiones.set([]);
    const h = hoy();
    const partes = [
      [`${anio - 1}-12-01`, `${anio - 1}-12-31`],
      [`${anio}-01-01`, `${anio}-03-31`],
      [`${anio}-04-01`, `${anio}-06-30`],
      [`${anio}-07-01`, `${anio}-09-30`],
      [`${anio}-10-01`, `${anio}-12-31`],
    ].filter(([desde]) => desde <= h);
    try {
      const r = await Promise.all(partes.map(([desde, hasta]) => this.api.marcas(desde, hasta)));
      if (turno !== this.pedido || empresaId !== this.empresa.id()) return;
      this.marcas.set(r.flatMap((x) => x.marcas));
      this.ausencias.set(r.flatMap((x) => x.ausencias));
      this.comisiones.set(r.flatMap((x) => x.comisiones ?? []));
    } catch (e) {
      if (turno === this.pedido) this.error.set(mensajeError(e) ?? 'Revisa tu conexión.');
    } finally {
      if (turno === this.pedido) this.cargando.set(false);
    }
  }

  protected alternar(id: string) {
    this.persona.update((x) => (x === id ? null : id));
  }

  protected elegirDia(fecha: string) {
    this.diaElegido.set(fecha);
  }

  protected numero(fecha: string) {
    return Number(fecha.slice(8));
  }
  protected inicialDia(fecha: string) {
    return ['D', 'L', 'M', 'M', 'J', 'V', 'S'][new Date(`${fecha}T12:00:00`).getDay()];
  }
  protected fechaLarga(fecha: string) {
    return new Date(`${fecha}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  protected texto(d: DiaInforme): string {
    if (d.estado === 'tarde') return `Llegó ${d.entrada} (${d.tardanza} min tarde)`;
    if (d.estado === 'justificado' && d.justificacion) return JUSTIFICACIONES[d.justificacion].nombre;
    if (d.estado === 'libre') return `${feriado(d.fecha) ?? 'Descanso'}${d.entrada ? ` · trabajó desde las ${d.entrada}` : ''}`;
    if (d.entrada) return `${NOMBRE[d.estado]} · ${d.entrada}${d.salida ? '–' + d.salida : ''}`;
    return NOMBRE[d.estado];
  }

  private archivo() {
    return `informe-asistencia-${this.rango().desde.slice(0, this.mes() ? 7 : 4)}`;
  }

  protected exportar() {
    descargarCsv(
      this.filas().map((f) => ({
        Puesto: f.puesto ?? '',
        Trabajador: f.nombre,
        'A tiempo': f.r.puntuales,
        Tardanzas: f.r.tardanzas,
        'Minutos tarde': f.r.minutosTarde,
        'Faltas sin justificar': f.r.faltas,
        Justificados: f.r.justificados,
        'Comisión / fuera de oficina': f.r.comisiones,
        'Por aprobar': f.r.pendientes,
        'Asistencia %': f.r.asistencia === null ? '' : Math.floor(f.r.asistencia),
        'Puntualidad %': f.r.puntualidad === null ? '' : Math.floor(f.r.puntualidad),
        Nivel: NIVELES[nivelDe(f.r)].nombre,
        Horas: aHoras(f.r.trabajados),
      })),
      `${this.archivo()}.csv`,
    );
  }

  protected async pdf() {
    this.generando.set(true);
    try {
      const { descargarInformeAsistencia } = await import('../../services/informe-asistencia-pdf');
      await descargarInformeAsistencia({
        empresa: this.empresa.actual()?.razonSocial ?? '',
        ruc: this.empresa.actual()?.ruc ?? null,
        periodo: this.titulo(),
        archivo: `${this.archivo()}.pdf`,
        total: this.total(),
        filas: this.filas(),
      });
    } catch {
      this.avisos.add({ severity: 'error', summary: 'No se pudo generar el PDF', life: 4000 });
    } finally {
      this.generando.set(false);
    }
  }
}
