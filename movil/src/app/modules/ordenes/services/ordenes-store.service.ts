import { HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { esSinConexion, mensajeError } from '../../../core/api/errores';
import { AuthService } from '../../../core/auth/auth.service';
import { AvisosService } from '../../../core/avisos/avisos.service';
import { EmpresaActualService } from '../../../core/empresa/empresa-actual.service';
import { RedService } from '../../../core/red/red.service';
import type { Cliente, EstadoOrden, Equipo, Informe, OrdenTrabajo } from '../models/ordenes.model';
import { esMia, hoy, normalizar, ordenar } from '../utils/ordenes';
import { OrdenesApi, type DatosOrden } from './ordenes-api.service';

const CLAVE = 'coldwork-tecnicos-datos';
/** Espera tras la última tecla antes de enviar (agrupa lo que se escribe seguido). */
const ESPERA_MS = 900;
/** Cerradas que se guardan en el celular (las abiertas se guardan todas). */
const DIAS_CERRADAS = 15;

interface Copia {
  ordenes: OrdenTrabajo[];
  equipos: Record<string, Equipo>;
  clientes: Record<string, Cliente>;
  personas: Record<string, string>;
  actualizado: string | null;
  pendientes: string[];
}

/**
 * Órdenes del técnico.
 *  - Abre con la última copia guardada en el celular (sirve sin señal) y luego pide lo nuevo.
 *  - Cada cambio del informe se ve al instante y se envía un momento después.
 *  - Sin señal, el cambio queda PENDIENTE en el celular y se reenvía solo cuando vuelve la conexión.
 *  - Cerrar (firma del cliente) exige conexión: el servidor la valida y deja la orden inmutable.
 */
@Injectable({ providedIn: 'root' })
export class OrdenesStore {
  private readonly api = inject(OrdenesApi);
  private readonly empresa = inject(EmpresaActualService);
  private readonly auth = inject(AuthService);
  private readonly red = inject(RedService);
  private readonly avisos = inject(AvisosService);

  readonly ordenes = signal<OrdenTrabajo[]>([]);
  readonly equipos = signal<Record<string, Equipo>>({});
  readonly clientes = signal<Record<string, Cliente>>({});
  private readonly personas = signal<Record<string, string>>({});
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly actualizado = signal<string | null>(null);
  /** Órdenes con cambios aún no guardados en el servidor. */
  readonly pendientes = signal<ReadonlySet<string>>(new Set());
  /** Dueño o admin: puede ver también las órdenes de los demás. */
  readonly verTodas = signal(false);

  readonly yo = computed(() => this.auth.usuario()?.id ?? null);
  readonly visibles = computed(() => {
    const todas = this.verTodas() && this.empresa.esAdmin();
    return ordenar(this.ordenes().filter((o) => todas || esMia(o, this.yo())));
  });
  readonly abiertas = computed(() => this.visibles().filter((o) => o.estado !== 'cerrada'));
  readonly cerradas = computed(() => this.visibles().filter((o) => o.estado === 'cerrada').reverse());
  readonly deHoy = computed(() => this.abiertas().filter((o) => o.fecha <= hoy()).length);

  private cargadoPara: string | null = null;
  private readonly temporizadores = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly cadenas = new Map<string, Promise<void>>();
  /** Contador de cambios por orden: solo se quita "pendiente" si no hubo otro cambio mientras se enviaba. */
  private readonly revision = new Map<string, number>();

  constructor() {
    effect(() => {
      const clave = this.clave();
      if (clave && clave !== this.cargadoPara) {
        this.cargadoPara = clave;
        untracked(() => {
          this.leerCopia();
          void this.recargar();
        });
      }
    });
    this.red.cuandoVuelva(() => void this.reenviarPendientes());
  }

  orden(id: string) {
    return this.ordenes().find((o) => o.id === id);
  }
  cliente(id: string) {
    return this.clientes()[id];
  }
  equipo(id: string) {
    return this.equipos()[id];
  }
  nombre(usuarioId: string) {
    return this.personas()[usuarioId] ?? 'Técnico';
  }

  /** Trae del servidor órdenes, equipos, clientes y nombres. Lo pendiente del celular no se pisa. */
  async recargar(): Promise<void> {
    if (!this.empresa.id()) return;
    this.cargando.set(true);
    const [o, e, c, p] = await Promise.allSettled([this.api.ordenes(), this.api.equipos(), this.api.clientes(), this.api.directorio()]);
    if (o.status === 'fulfilled') {
      const locales = new Map(this.ordenes().map((x) => [x.id, x]));
      const pend = this.pendientes();
      this.ordenes.set(o.value.map((x) => (pend.has(x.id) && locales.has(x.id) ? locales.get(x.id)! : normalizar(x))));
      this.actualizado.set(new Date().toISOString());
      this.error.set(null);
    } else {
      this.error.set(mensajeError(o.reason));
    }
    if (e.status === 'fulfilled') this.equipos.set(Object.fromEntries(e.value.map((x) => [x.id, x])));
    if (c.status === 'fulfilled') {
      this.clientes.set(
        Object.fromEntries(
          c.value.filter((x) => x.esCliente).map((x) => [x.id, { id: x.id, razonSocial: x.razonSocial, numeroDocumento: x.numeroDocumento, contacto: x.contacto, telefono: x.telefono, direccion: x.direccion }]),
        ),
      );
    }
    if (p.status === 'fulfilled') this.personas.set(Object.fromEntries(p.value.map((x) => [x.usuarioId, x.nombre])));
    this.cargando.set(false);
    this.guardarCopia();
    if (this.pendientes().size) void this.reenviarPendientes();
  }

  /** Cambio en el informe (se envía solo un momento después). */
  cambiarInforme(id: string, cambios: Partial<Informe>) {
    const o = this.orden(id);
    if (!o || o.estado === 'cerrada') return;
    this.aplicar(id, { informe: { ...o.informe, ...cambios } });
  }

  /** Avanza el estado (empezar / terminar) con los datos del informe que correspondan. */
  cambiarEstado(id: string, estado: Exclude<EstadoOrden, 'cerrada'>, cambios: Partial<Informe> = {}) {
    const o = this.orden(id);
    if (!o || o.estado === 'cerrada') return;
    this.aplicar(id, { estado, informe: { ...o.informe, ...cambios } });
  }

  /** Cierra YA (no en segundo plano): el servidor exige firma y nombre, y deja la orden inmutable. */
  async cerrar(id: string): Promise<boolean> {
    const antes = this.orden(id);
    if (!antes) return false;
    this.actualizarLocal(id, { estado: 'cerrada' });
    try {
      await this.enviarAhora(id);
      return true;
    } catch (e) {
      this.actualizarLocal(id, { estado: antes.estado });
      if (esSinConexion(e)) this.avisos.error('Para cerrar con la firma del cliente necesitas señal. Los datos quedan guardados en el celular.');
      return false;
    }
  }

  /** Reintenta enviar todo lo pendiente (al volver la señal o a mano). */
  async reenviarPendientes(): Promise<void> {
    await Promise.allSettled([...this.pendientes()].map((id) => this.enviarAhora(id)));
  }

  // ─── Internos ───────────────────────────────────────────────────
  private aplicar(id: string, cambios: Partial<OrdenTrabajo>) {
    this.actualizarLocal(id, cambios);
    this.revision.set(id, (this.revision.get(id) ?? 0) + 1);
    this.marcarPendiente(id, true);
    const previo = this.temporizadores.get(id);
    if (previo) clearTimeout(previo);
    this.temporizadores.set(
      id,
      setTimeout(() => {
        this.temporizadores.delete(id);
        void this.enviarAhora(id).catch(() => undefined);
      }, ESPERA_MS),
    );
  }

  private actualizarLocal(id: string, cambios: Partial<OrdenTrabajo>) {
    this.ordenes.update((l) => l.map((o) => (o.id === id ? { ...o, ...cambios } : o)));
    this.guardarCopia();
  }

  /** Envía la orden después de lo que ya esté en camino para ella (así la versión siempre es la última). */
  private enviarAhora(id: string): Promise<void> {
    const t = this.temporizadores.get(id);
    if (t) {
      clearTimeout(t);
      this.temporizadores.delete(id);
    }
    const p = (this.cadenas.get(id) ?? Promise.resolve()).catch(() => undefined).then(() => this.enviar(id));
    this.cadenas.set(id, p);
    return p;
  }

  private async enviar(id: string): Promise<void> {
    const o = this.orden(id);
    if (!o) return;
    const rev = this.revision.get(id) ?? 0;
    try {
      const r = await this.api.guardarOrden(id, datosDe(o), o.version);
      this.ordenes.update((l) =>
        l.map((x) => (x.id === id ? { ...x, numero: r.numero ?? x.numero, informeNumero: r.informeNumero ?? x.informeNumero, version: r.version } : x)),
      );
      if ((this.revision.get(id) ?? 0) === rev) this.marcarPendiente(id, false);
      this.guardarCopia();
    } catch (e) {
      if (esSinConexion(e)) throw e; // queda pendiente; se reenvía al volver la señal
      // El servidor rechazó el cambio (otra persona la cambió, ya estaba cerrada, dato inválido):
      // se muestra el motivo y se vuelve a lo que tiene el servidor.
      this.avisos.error(mensajeError(e));
      this.marcarPendiente(id, false);
      if (e instanceof HttpErrorResponse && e.status !== 401) void this.recargar();
      throw e;
    }
  }

  private marcarPendiente(id: string, si: boolean) {
    this.pendientes.update((s) => {
      if (s.has(id) === si) return s;
      const n = new Set(s);
      if (si) n.add(id);
      else n.delete(id);
      return n;
    });
  }

  private clave(): string | null {
    const e = this.empresa.id();
    const u = this.yo();
    return e && u ? `${CLAVE}:${e}:${u}` : null;
  }

  private leerCopia() {
    const clave = this.clave();
    try {
      const c = JSON.parse((clave && localStorage.getItem(clave)) || 'null') as Copia | null;
      this.ordenes.set(c?.ordenes ?? []);
      this.equipos.set(c?.equipos ?? {});
      this.clientes.set(c?.clientes ?? {});
      this.personas.set(c?.personas ?? {});
      this.actualizado.set(c?.actualizado ?? null);
      this.pendientes.set(new Set(c?.pendientes ?? []));
    } catch {
      this.ordenes.set([]);
    }
  }

  private guardarCopia() {
    const clave = this.clave();
    if (!clave) return;
    const limite = new Date(Date.now() - DIAS_CERRADAS * 86_400_000).toISOString().slice(0, 10);
    const copia: Copia = {
      // Solo lo del técnico (y sin las cerradas antiguas): el celular tiene poco espacio
      ordenes: this.ordenes().filter((o) => (esMia(o, this.yo()) || this.pendientes().has(o.id)) && (o.estado !== 'cerrada' || o.fecha >= limite)),
      equipos: this.equipos(),
      clientes: this.clientes(),
      personas: this.personas(),
      actualizado: this.actualizado(),
      pendientes: [...this.pendientes()],
    };
    try {
      localStorage.setItem(clave, JSON.stringify(copia));
    } catch {
      // Sin espacio: se sigue trabajando en memoria
    }
  }

  /** Al cerrar sesión: se borran las copias de este celular. */
  limpiar() {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(`${CLAVE}:`))
      .forEach((k) => localStorage.removeItem(k));
    this.temporizadores.forEach((t) => clearTimeout(t));
    this.temporizadores.clear();
    this.ordenes.set([]);
    this.pendientes.set(new Set());
    this.cargadoPara = null;
  }
}

/** Lo que se envía al servidor (sin lo que pone el servidor). */
export function datosDe(o: OrdenTrabajo): DatosOrden {
  return {
    clienteId: o.clienteId,
    equipoId: o.equipoId,
    expedienteId: o.expedienteId,
    tipo: o.tipo,
    prioridad: o.prioridad,
    tecnicos: o.tecnicos,
    fecha: o.fecha,
    hora: o.hora || null,
    descripcion: o.descripcion,
    estado: o.estado,
    informe: o.informe,
  };
}
