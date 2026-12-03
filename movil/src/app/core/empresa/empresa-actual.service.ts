import { computed, inject, Injectable, Injector, signal } from '@angular/core';
import { ApiService } from '../api/api.service';
import { AuthService } from '../auth/auth.service';
import { veTodo, type Area, type MiEmpresa } from './empresa.model';

const CLAVE = 'coldwork-tecnicos-empresa';
const CLAVE_LISTA = 'coldwork-tecnicos-mis-empresas';

/**
 * Empresa con la que trabaja el técnico y lo que puede ver en ella (rol + áreas).
 * La lista se guarda en el celular: así la app abre aunque no haya señal.
 * Es solo para pintar la pantalla: los permisos reales los exige siempre el backend.
 */
@Injectable({ providedIn: 'root' })
export class EmpresaActualService {
  private readonly api = inject(ApiService);
  private readonly injector = inject(Injector);

  readonly empresas = signal<MiEmpresa[]>([]);
  private readonly elegidaId = signal<string | null>(localStorage.getItem(CLAVE));
  readonly ultimaElegida = this.elegidaId.asReadonly();
  private carga: Promise<MiEmpresa[]> | null = null;

  readonly actual = computed(() => {
    const lista = this.empresas();
    return lista.find((e) => e.id === this.elegidaId()) ?? lista[0] ?? null;
  });
  readonly id = computed(() => this.actual()?.id ?? null);
  readonly esAdmin = computed(() => veTodo(this.actual()?.rol));

  puede(area: Area): boolean {
    const e = this.actual();
    return !!e && (veTodo(e.rol) || e.areas.includes(area));
  }

  /** Trae "mis empresas" una vez; si hay copia en el celular, la usa al instante y confirma después. */
  asegurar(): Promise<MiEmpresa[]> {
    if (this.carga) return this.carga;
    const pedido = this.pedir();
    const guardada = this.leerCache();
    if (guardada) {
      this.empresas.set(guardada);
      pedido.catch(() => undefined);
      this.carga = Promise.resolve(guardada);
    } else {
      this.carga = pedido;
    }
    return this.carga;
  }

  recargar(): Promise<MiEmpresa[]> {
    this.carga = this.pedir();
    return this.carga;
  }

  elegir(id: string) {
    this.elegidaId.set(id);
    localStorage.setItem(CLAVE, id);
  }

  /** Al cerrar sesión se borra lo guardado de las empresas en este celular. */
  limpiar() {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(`${CLAVE_LISTA}:`))
      .forEach((k) => localStorage.removeItem(k));
    this.empresas.set([]);
    this.carga = null;
  }

  private pedir(): Promise<MiEmpresa[]> {
    return this.api.get<MiEmpresa[]>('/empresas/mias').then(
      (lista) => {
        this.empresas.set(lista);
        const clave = this.claveCache();
        if (clave) localStorage.setItem(clave, JSON.stringify(lista));
        return lista;
      },
      (e: unknown) => {
        this.carga = null; // permite reintentar
        throw e;
      },
    );
  }

  private claveCache(): string | null {
    const usuario = this.injector.get(AuthService).usuario()?.id;
    return usuario ? `${CLAVE_LISTA}:${usuario}` : null;
  }

  private leerCache(): MiEmpresa[] | null {
    const clave = this.claveCache();
    if (!clave) return null;
    try {
      const lista = JSON.parse(localStorage.getItem(clave) ?? 'null') as unknown;
      return Array.isArray(lista) && lista.length ? (lista as MiEmpresa[]) : null;
    } catch {
      return null;
    }
  }
}
