import { HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { MessageService } from 'primeng/api';
import { esSinConexion, mensajeError } from '../../../core/api/errores';
import { AuthService } from '../../../core/auth/services/auth.service';
import { EmpresaActualService } from '../../../core/empresa/services/empresa-actual.service';
import { RedService } from '../../../core/red/red.service';
import { MEDICIONES } from '../data/catalogos';
import type { Cliente, Equipo, EstadoOrden, Informe, Mensaje, OrdenTrabajo, SeccionInforme, Tecnico } from '../models/servicios.model';
import { omitir } from '../utils/omitir';
import { DatosEmpresa } from './datos-empresa.service';
import { OperacionesApi } from './operaciones-api.service';

const CLAVE = 'coldwork-servicios-datos';
/** Espera tras la última tecla antes de enviar (agrupa lo que se escribe seguido). */
const ESPERA_MS = 700;
/** Cerradas que se guardan en el equipo (las abiertas se guardan todas). */
const DIAS_CERRADAS = 15;

/** Copia local (por empresa + usuario) para abrir y trabajar sin conexión. */
interface Copia {
  equipos: Equipo[];
  ordenes: OrdenTrabajo[];
  pendientes: string[];
  equiposPendientes: string[];
}

/**
 * Área técnica guardada en la base de datos: equipos de los clientes y órdenes de trabajo con su
 * informe. La pantalla cambia al instante y se guarda en segundo plano; el número de OT lo pone
 * el servidor. Una OT cerrada (firmada) ya no se puede cambiar.
 *
 * Sin conexión: la app abre con la última copia guardada en este equipo y cada cambio del informe
 * queda PENDIENTE; al volver la señal se reenvía solo, sin pisar lo que el técnico escribió.
 * Cerrar con la firma del cliente sí necesita conexión (el servidor la valida).
 */
@Injectable({ providedIn: 'root' })
export class ServiciosStore {
  private readonly datos = inject(DatosEmpresa);
  private readonly api = inject(OperacionesApi);
  private readonly empresa = inject(EmpresaActualService);
  private readonly auth = inject(AuthService);
  private readonly red = inject(RedService);
  private readonly avisos = inject(MessageService);
  private cargadoPara: string | null = null;

  readonly cargando = signal(false);
  /** true una vez terminada la primera carga, para distinguir "cargando" de "no existe". */
  readonly listo = signal(false);
  /** Órdenes con cambios aún no guardados en el servidor. */
  readonly pendientes = signal<ReadonlySet<string>>(new Set());
  /** Cantidad sin guardar en el servidor (indicador "guardando / sin subir"). */
  readonly guardando = computed(() => this.pendientes().size);

  /** Personal con el área técnica (Equipo y accesos). */
  readonly tecnicos = computed<Tecnico[]>(() =>
    this.datos.conArea('tecnica').map((m) => ({ id: m.usuarioId, nombre: m.nombre, especialidad: 'Área técnica', sctrHasta: null })),
  );

  /** Clientes de Finanzas · Clientes y proveedores. */
  readonly clientes = computed<Cliente[]>(() =>
    this.datos.clientes().map((t) => ({
      id: t.id,
      razonSocial: t.razonSocial,
      ruc: t.numeroDocumento,
      contacto: t.contacto ?? '',
      direccion: t.direccion ?? '',
    })),
  );

  readonly equipos = signal<Equipo[]>([]);
  readonly ordenes = signal<OrdenTrabajo[]>([]);

  readonly porEstado = computed(() => {
    const grupos: Record<EstadoOrden, OrdenTrabajo[]> = { programada: [], en_curso: [], por_firmar: [], cerrada: [] };
    for (const o of this.ordenes()) grupos[o.estado].push(o);
    return grupos;
  });

  /** Quién está editando cada orden en tiempo real (se llenará con Supabase Realtime). */
  readonly presencia = signal<Record<string, { tecnicoId: string; seccion: SeccionInforme }[]>>({});

  private readonly temporizadores = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly cadenas = new Map<string, Promise<void>>();
  /** Contador de cambios por orden: solo se quita "pendiente" si no hubo otro cambio mientras se enviaba. */
  private readonly revision = new Map<string, number>();
  /** Equipos creados que aún no se guardaron en el servidor. */
  private readonly equiposPend = new Set<string>();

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

  /** Trae del servidor equipos y órdenes. Lo pendiente del equipo no se pisa. */
  async recargar() {
    if (!this.empresa.id()) return;
    this.cargando.set(true);
    const [e, o] = await Promise.allSettled([this.api.equipos(), this.api.ordenes()]);
    if (e.status === 'fulfilled') this.equipos.set(e.value);
    if (o.status === 'fulfilled') {
      const locales = new Map(this.ordenes().map((x) => [x.id, x]));
      const pend = this.pendientes();
      this.ordenes.set(
        o.value.map((x) => (pend.has(x.id) && locales.has(x.id) ? locales.get(x.id)! : { ...x, informe: { ...informeVacio(), ...x.informe }, mensajes: [] })),
      );
    }
    this.cargando.set(false);
    this.listo.set(true);
    this.guardarCopia();
    if (this.pendientes().size || this.equiposPend.size) void this.reenviarPendientes();
  }

  cliente(id: string) {
    return this.clientes().find((c) => c.id === id);
  }
  equipo(id: string) {
    return this.equipos().find((e) => e.id === id);
  }
  tecnico(id: string) {
    return this.tecnicos().find((t) => t.id === id) ?? (this.datos.persona(id) ? { id, nombre: this.datos.persona(id)!.nombre, especialidad: '', sctrHasta: null } : undefined);
  }
  orden(id: string) {
    return this.ordenes().find((o) => o.id === id);
  }

  /** Registra un equipo del cliente (se guarda al momento; sin señal queda pendiente). */
  agregarEquipo(e: Omit<Equipo, 'id'>): Equipo {
    const nuevo = { ...e, id: crypto.randomUUID() };
    this.equipos.update((l) => [...l, nuevo]);
    this.equiposPend.add(nuevo.id);
    this.guardarCopia();
    void this.enviarEquipo(nuevo.id);
    return nuevo;
  }

  crear(o: Omit<OrdenTrabajo, 'id' | 'numero' | 'estado' | 'informe' | 'mensajes'>): OrdenTrabajo {
    const nueva: OrdenTrabajo = { ...o, id: crypto.randomUUID(), numero: '…', estado: 'programada', informe: informeVacio(), mensajes: [], version: 0 };
    this.ordenes.update((l) => [nueva, ...l]);
    this.revision.set(nueva.id, (this.revision.get(nueva.id) ?? 0) + 1);
    this.marcarPendiente(nueva.id, true);
    void this.enviarAhora(nueva.id).catch(() => undefined);
    return nueva;
  }

  /** Espera a que la orden ya tenga su número del servidor (para el historial del servicio). */
  async numeroDe(id: string): Promise<string> {
    await this.enviarAhora(id).catch(() => undefined);
    return this.orden(id)?.numero ?? '';
  }

  actualizar(id: string, cambios: Partial<OrdenTrabajo>) {
    this.aplicar(id, cambios);
  }

  actualizarInforme(id: string, cambios: Partial<Informe>) {
    const o = this.orden(id);
    if (!o) return;
    this.aplicar(id, { informe: { ...o.informe, ...cambios } });
  }

  /** Cierra la orden YA (no en segundo plano): el servidor exige la firma y la deja inmutable. */
  async cerrar(id: string): Promise<boolean> {
    const antes = this.orden(id)?.estado;
    this.ordenes.update((l) => l.map((o) => (o.id === id ? { ...o, estado: 'cerrada' } : o)));
    this.guardarCopia();
    try {
      await this.enviarAhora(id);
      return true;
    } catch (e) {
      if (antes) {
        this.ordenes.update((l) => l.map((o) => (o.id === id ? { ...o, estado: antes } : o)));
        this.guardarCopia();
      }
      if (esSinConexion(e)) this.avisos.add({ severity: 'error', summary: 'Necesitas conexión', detail: 'Para cerrar con la firma del cliente necesitas señal. Los datos quedan guardados en este equipo.', life: 6000 });
      return false;
    }
  }

  /** Reintenta enviar todo lo pendiente (al volver la señal o a mano). */
  async reenviarPendientes(): Promise<void> {
    await Promise.allSettled([
      ...[...this.pendientes()].map((id) => this.enviarAhora(id)),
      ...[...this.equiposPend].map((id) => this.enviarEquipo(id)),
    ]);
  }

  async cargarMensajes(id: string) {
    const m = await this.api.mensajes(id).catch(() => null);
    if (m) this.ordenes.update((l) => l.map((o) => (o.id === id ? { ...o, mensajes: m } : o)));
  }

  async enviarMensaje(id: string, texto: string) {
    try {
      const m = await this.api.enviarMensaje(id, texto);
      this.ordenes.update((l) => l.map((o) => (o.id === id ? { ...o, mensajes: [...o.mensajes, m as Mensaje] } : o)));
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se envió el mensaje', detail: mensajeError(e) ?? 'Revisa tu conexión.', life: 5000 });
    }
  }

  // ─── Internos ───────────────────────────────────────────────────
  private aplicar(id: string, cambios: Partial<OrdenTrabajo>) {
    this.ordenes.update((l) => l.map((o) => (o.id === id ? { ...o, ...cambios } : o)));
    this.guardarCopia();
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
      const r = await this.api.guardarOrden(id, omitir(o, 'mensajes', 'numero', 'version', 'informeNumero'), o.version ?? 0);
      this.ordenes.update((l) =>
        l.map((x) => (x.id === id ? { ...x, numero: r.numero ?? x.numero, informeNumero: r.informeNumero ?? x.informeNumero, version: r.version } : x)),
      );
      if ((this.revision.get(id) ?? 0) === rev) this.marcarPendiente(id, false);
      this.guardarCopia();
    } catch (e) {
      if (esSinConexion(e)) throw e; // queda pendiente; se reenvía al volver la señal
      // El servidor rechazó el cambio (otra persona la cambió, ya estaba cerrada, dato inválido):
      // se muestra el motivo y se vuelve a lo que tiene el servidor.
      this.avisos.add({ severity: 'error', summary: 'No se guardó el cambio', detail: mensajeError(e) ?? 'Revisa tu conexión.', life: 6000 });
      this.marcarPendiente(id, false);
      if (e instanceof HttpErrorResponse && e.status !== 401) void this.recargar();
      throw e;
    }
  }

  private async enviarEquipo(id: string): Promise<void> {
    const eq = this.equipo(id);
    if (!eq) {
      this.equiposPend.delete(id);
      return;
    }
    try {
      await this.api.guardarEquipo(id, omitir(eq, 'id'));
      this.equiposPend.delete(id);
      this.guardarCopia();
    } catch (e) {
      if (esSinConexion(e)) throw e; // queda pendiente
      this.avisos.add({ severity: 'error', summary: 'No se guardó el equipo', detail: mensajeError(e) ?? 'Revisa tu conexión.', life: 6000 });
      this.equiposPend.delete(id);
      this.equipos.update((l) => l.filter((x) => x.id !== id));
      this.guardarCopia();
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
    this.guardarCopia();
  }

  private clave(): string | null {
    const e = this.empresa.id();
    const u = this.auth.usuario()?.id;
    return e && u ? `${CLAVE}:${e}:${u}` : null;
  }

  private leerCopia() {
    const clave = this.clave();
    try {
      const c = JSON.parse((clave && localStorage.getItem(clave)) || 'null') as Copia | null;
      this.equipos.set(c?.equipos ?? []);
      this.ordenes.set(c?.ordenes ?? []);
      this.pendientes.set(new Set(c?.pendientes ?? []));
      this.equiposPend.clear();
      (c?.equiposPendientes ?? []).forEach((id) => this.equiposPend.add(id));
    } catch {
      this.equipos.set([]);
      this.ordenes.set([]);
    }
  }

  private guardarCopia() {
    const clave = this.clave();
    if (!clave) return;
    const limite = new Date(Date.now() - DIAS_CERRADAS * 86_400_000).toISOString().slice(0, 10);
    const copia: Copia = {
      equipos: this.equipos(),
      // Sin las cerradas antiguas ni el chat: el equipo tiene poco espacio.
      ordenes: this.ordenes()
        .filter((o) => o.estado !== 'cerrada' || o.fecha >= limite || this.pendientes().has(o.id))
        .map((o) => ({ ...o, mensajes: [] })),
      pendientes: [...this.pendientes()],
      equiposPendientes: [...this.equiposPend],
    };
    try {
      localStorage.setItem(clave, JSON.stringify(copia));
    } catch {
      // Sin espacio: se sigue trabajando en memoria.
    }
  }

  /** Al cerrar sesión: borra las copias guardadas en este equipo. */
  limpiar() {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(`${CLAVE}:`))
      .forEach((k) => localStorage.removeItem(k));
    this.temporizadores.forEach((t) => clearTimeout(t));
    this.temporizadores.clear();
    this.equiposPend.clear();
    this.equipos.set([]);
    this.ordenes.set([]);
    this.pendientes.set(new Set());
    this.cargadoPara = null;
  }
}

export function informeVacio(): Informe {
  return {
    ats: {},
    mediciones: MEDICIONES.map((m) => ({ clave: m.clave, valor: null })),
    diagnostico: '',
    trabajos: '',
    repuestos: [],
    gasCargadoKg: null,
    gasRecuperadoKg: null,
    areas: [],
    cuadros: [],
    fotos: [],
    recomendaciones: '',
    equipoOperativo: null,
  };
}
