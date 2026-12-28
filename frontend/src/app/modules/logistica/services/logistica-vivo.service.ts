import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AuthService } from '../../../core/auth/services/auth.service';
import { EmpresaActualService } from '../../../core/empresa/services/empresa-actual.service';
import { RendicionesApi, type Entrega } from '../../rendiciones/services/rendiciones-api.service';
import { novedades, porResolver } from '../models/avisos';
import type { Llegada, OrdenCompra, Salida } from '../models/logistica.model';
import { hoyISO } from '../models/plazos';
import { AvisosLeidosService } from './avisos-leidos.service';
import { GuiasApi, type Guia } from './guias-api.service';
import { LogisticaStore } from './logistica-store.service';
import { MovimientosService } from './movimientos.service';
import { OrdenesCompraService } from './ordenes-compra.service';

/**
 * Datos que comparten el dashboard y la campana de Logística: se piden una vez y los dos
 * muestran lo mismo. Los avisos leídos se guardan en la base, por usuario y empresa.
 */
@Injectable({ providedIn: 'root' })
export class LogisticaVivo {
  private readonly store = inject(LogisticaStore);
  private readonly ordenesApi = inject(OrdenesCompraService);
  private readonly movimientosApi = inject(MovimientosService);
  private readonly guiasApi = inject(GuiasApi);
  private readonly leidosApi = inject(AvisosLeidosService);
  private readonly rendicionesApi = inject(RendicionesApi);
  private readonly empresa = inject(EmpresaActualService);
  private readonly auth = inject(AuthService);

  readonly hoy = signal(hoyISO());
  readonly ordenes = signal<OrdenCompra[]>([]);
  readonly llegadas = signal<Llegada[]>([]);
  readonly salidas = signal<Salida[]>([]);
  readonly guias = signal<Guia[]>([]);
  readonly rendiciones = signal<Entrega[]>([]);
  /** false hasta la primera respuesta. */
  readonly listo = signal(false);
  /** Alguna parte no se pudo cargar: los números pueden estar incompletos. */
  readonly incompleto = signal(false);

  private readonly datos = computed(() => ({
    productos: this.store.productos(),
    ordenes: this.ordenes(),
    llegadas: this.llegadas(),
    guias: this.guias(),
    rendiciones: this.rendiciones(),
  }));
  readonly porResolver = computed(() => porResolver(this.datos(), this.hoy()));
  readonly novedades = computed(() => novedades(this.datos(), this.hoy()));

  private readonly leidos = signal<ReadonlySet<string>>(new Set());
  readonly sinLeer = computed(() =>
    [...this.porResolver(), ...this.novedades()].filter((a) => !this.leidos().has(a.id)),
  );

  private readonly clave = computed(() => {
    const empresa = this.empresa.id();
    const usuario = this.auth.usuario()?.id;
    return empresa && usuario ? `${empresa}:${usuario}` : null;
  });
  private pedido = 0;
  /** Sube con cada marca: una lista pedida antes de marcar no debe pisarla. */
  private marcas = 0;

  constructor() {
    effect(() => {
      const clave = this.clave();
      untracked(() => {
        this.vaciar();
        this.store.limpiar();
        if (clave) void this.recargar();
      });
    });
  }

  leido(id: string): boolean {
    return this.leidos().has(id);
  }

  marcar(id: string, leido: boolean): Promise<boolean> {
    return this.guardar([id], leido);
  }

  marcarTodos(): Promise<boolean> {
    return this.guardar(
      this.sinLeer().map((a) => a.id),
      true,
    );
  }

  async recargar(): Promise<void> {
    const n = ++this.pedido;
    const marcas = this.marcas;
    this.hoy.set(hoyISO());
    const [catalogos, ordenes, llegadas, salidas, guias, rendiciones, leidos] = await Promise.allSettled([
      this.store.traer(),
      this.ordenesApi.listar(),
      this.movimientosApi.llegadas(),
      this.movimientosApi.salidas(),
      this.guiasApi.listar(),
      this.rendicionesApi.listar('mias'),
      this.leidosApi.listar(),
    ]);
    // Llegó tarde: ya se cambió de empresa o hay un pedido más nuevo
    if (n !== this.pedido) return;
    if (ordenes.status === 'fulfilled') this.ordenes.set(ordenes.value);
    if (llegadas.status === 'fulfilled') this.llegadas.set(llegadas.value);
    if (salidas.status === 'fulfilled') this.salidas.set(salidas.value);
    if (guias.status === 'fulfilled') this.guias.set(guias.value);
    if (rendiciones.status === 'fulfilled') this.rendiciones.set(rendiciones.value);
    if (leidos.status === 'fulfilled' && marcas === this.marcas) this.leidos.set(new Set(leidos.value));
    this.incompleto.set(
      [catalogos, ordenes, llegadas, salidas, guias, rendiciones, leidos].some((r) => r.status === 'rejected'),
    );
    this.listo.set(true);
    if (!this.incompleto()) await this.olvidarResueltos();
  }

  /** Lo resuelto deja de estar leído: si el problema vuelve (otra vez agotado), avisa de nuevo. */
  private async olvidarResueltos() {
    const vigentes = new Set([...this.porResolver(), ...this.novedades()].map((a) => a.id));
    const viejos = [...this.leidos()].filter((id) => !vigentes.has(id));
    if (viejos.length) await this.guardar(viejos, false);
  }

  private vaciar() {
    this.pedido++;
    this.ordenes.set([]);
    this.llegadas.set([]);
    this.salidas.set([]);
    this.guias.set([]);
    this.rendiciones.set([]);
    this.leidos.set(new Set());
    this.listo.set(false);
    this.incompleto.set(false);
  }

  /** Cambia en pantalla al instante y lo guarda; si la base no responde, vuelve a como estaba. */
  private async guardar(ids: string[], leido: boolean): Promise<boolean> {
    if (!ids.length) return true;
    const clave = this.clave();
    this.marcas++;
    this.aplicar(ids, leido);
    try {
      await this.leidosApi.marcar(ids, leido);
      return true;
    } catch {
      if (clave === this.clave()) this.aplicar(ids, !leido);
      return false;
    }
  }

  private aplicar(ids: string[], leido: boolean) {
    this.leidos.update((antes) => {
      const s = new Set(antes);
      for (const id of ids) {
        if (leido) s.add(id);
        else s.delete(id);
      }
      return s;
    });
  }
}
