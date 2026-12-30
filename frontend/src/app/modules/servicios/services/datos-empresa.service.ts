import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/services/auth.service';
import { EmpresaActualService } from '../../../core/empresa/services/empresa-actual.service';
import type { Area } from '../../../core/permisos/areas';
import type { Tercero } from '../../finanzas/models/finanzas.model';
import { FinanzasApi } from '../../finanzas/services/finanzas-api.service';
import { OperacionesApi, type PersonaDirectorio } from './operaciones-api.service';

const CLAVE = 'coldwork-datos-empresa';

/**
 * Datos REALES de la empresa que comparten los módulos: clientes (Finanzas · Clientes y
 * proveedores) y personal (directorio: nombre y áreas, sin correos; lo ve todo miembro).
 * Se carga una vez por empresa y lo reutilizan Asistencia, Servicios y Cotizaciones.
 */
@Injectable({ providedIn: 'root' })
export class DatosEmpresa {
  private readonly finanzas = inject(FinanzasApi);
  private readonly ope = inject(OperacionesApi);
  private readonly empresa = inject(EmpresaActualService);
  private readonly auth = inject(AuthService);

  readonly terceros = signal<Tercero[]>([]);
  readonly miembros = signal<PersonaDirectorio[]>([]);
  readonly cargando = signal(false);
  private cargadaPara: string | null = null;

  readonly clientes = computed(() => this.terceros().filter((t) => t.esCliente && t.activo));
  readonly activos = computed(() => this.miembros().filter((m) => m.activo));

  /** Quien está usando la app. El nombre sale del directorio (perfil) y, si no, de su cuenta. */
  readonly yo = computed(() => {
    const u = this.auth.usuario();
    const id = u?.id ?? '';
    const delPerfil = this.miembros().find((m) => m.usuarioId === id)?.nombre;
    const meta = (u?.user_metadata?.['nombre'] as string | undefined) ?? (u?.user_metadata?.['full_name'] as string | undefined);
    return { id, nombre: delPerfil?.trim() || meta?.trim() || 'Tú', correo: u?.email ?? '' };
  });

  constructor() {
    // Al cambiar de empresa, los datos son otros
    effect(() => {
      const id = this.empresa.id();
      if (id && id !== this.cargadaPara) void this.cargar(id);
    });
  }

  persona(id: string) {
    return this.miembros().find((m) => m.usuarioId === id);
  }

  conArea(area: Area): PersonaDirectorio[] {
    return this.activos().filter((m) => m.rol === 'dueno' || m.rol === 'admin' || m.areas.includes(area));
  }

  async recargarClientes() {
    this.terceros.set(await this.finanzas.terceros().catch(() => this.terceros()));
    this.guardarCopia();
  }

  private async cargar(empresaId: string) {
    this.cargadaPara = empresaId;
    // Abre con la última copia guardada (sirve sin conexión) y luego pide lo nuevo.
    this.leerCopia(empresaId);
    this.cargando.set(true);
    // Cada parte puede no estar permitida para quien entra: se usa lo que se pueda.
    const [t, d] = await Promise.allSettled([this.finanzas.terceros(), this.ope.directorio()]);
    if (t.status === 'fulfilled') this.terceros.set(t.value);
    if (d.status === 'fulfilled') this.miembros.set(d.value);
    this.cargando.set(false);
    this.guardarCopia();
  }

  private leerCopia(empresaId: string) {
    try {
      const c = JSON.parse(localStorage.getItem(`${CLAVE}:${empresaId}`) || 'null') as { terceros?: Tercero[]; miembros?: PersonaDirectorio[] } | null;
      this.terceros.set(c?.terceros ?? []);
      this.miembros.set(c?.miembros ?? []);
    } catch {
      this.terceros.set([]);
      this.miembros.set([]);
    }
  }

  private guardarCopia() {
    const id = this.cargadaPara;
    if (!id) return;
    try {
      localStorage.setItem(`${CLAVE}:${id}`, JSON.stringify({ terceros: this.terceros(), miembros: this.miembros() }));
    } catch {
      // Sin espacio: se sigue en memoria.
    }
  }
}
