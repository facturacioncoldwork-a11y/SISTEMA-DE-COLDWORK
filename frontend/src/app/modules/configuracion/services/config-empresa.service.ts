import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { ApiService } from '../../../core/api/services/api.service';
import { EmpresaActualService } from '../../../core/empresa/services/empresa-actual.service';
import { fijarLogoEmpresa } from '../../../shared/utils/logo-empresa';

export interface CuentaBancaria {
  banco: string;
  moneda: 'PEN' | 'USD';
  numero: string;
  cci: string;
}

/** Sistema → Configuración. Mismos nombres que el backend (/empresas/actual/config). */
export interface ConfigEmpresa {
  telefono: string;
  correo: string;
  web: string;
  correoOrdenes: string;
  cuentas: CuentaBancaria[];
  /** Cuenta de detracciones (Banco de la Nación); vacía si no se usa. */
  cuentaDetraccion: { numero: string; cci: string };
  cotPrefijo: string;
  cotValidezProy: number;
  cotValidezServ: number;
  cotDetraccion: number;
  cotNotas: string;
  /** Quien firma por la empresa (planilla de movilidad y otros formatos). */
  representanteNombre: string;
  representanteDni: string;
  /** Ruta del logo en el almacenamiento privado (null = el de COLDWORK). */
  logo?: string | null;
  /** Enlace firmado para mostrarlo (vence en 1 h; se renueva al recargar). */
  logoUrl?: string | null;
}

export const CONFIG_POR_DEFECTO: ConfigEmpresa = {
  telefono: '',
  correo: '',
  web: '',
  correoOrdenes: '',
  cuentas: [],
  cuentaDetraccion: { numero: '', cci: '' },
  cotPrefijo: 'COT-',
  cotValidezProy: 15,
  cotValidezServ: 7,
  cotDetraccion: 12,
  cotNotas: 'No incluye obras civiles ni acometidas eléctricas.',
  representanteNombre: '',
  representanteDni: '',
};

/**
 * Configuración de la empresa actual, cargada una vez por empresa y compartida por la pantalla
 * de Configuración, las cotizaciones (valores por defecto) y sus PDF (cuentas y correo).
 */
@Injectable({ providedIn: 'root' })
export class ConfigEmpresaService {
  private readonly api = inject(ApiService);
  private readonly empresa = inject(EmpresaActualService);
  private cargadaPara: string | null = null;

  readonly config = signal<ConfigEmpresa>(CONFIG_POR_DEFECTO);
  readonly cargada = signal(false);

  constructor() {
    effect(() => {
      const id = this.empresa.id();
      if (id && id !== this.cargadaPara) {
        this.cargadaPara = id;
        this.cargada.set(false);
        void this.recargar();
      }
    });
  }

  /** Logo para mostrar (enlace firmado); null = el de COLDWORK. */
  readonly logoUrl = computed(() => this.config().logoUrl ?? null);

  /** false mientras se averigua el logo de la empresa (para no mostrar antes el de COLDWORK). */
  readonly logoListo = computed(() => !this.empresa.id() || this.cargada());

  async recargar() {
    try {
      const c = {
        ...CONFIG_POR_DEFECTO,
        ...(await this.api.get<ConfigEmpresa>('/empresas/actual/config')),
      };
      this.config.set(c);
      fijarLogoEmpresa(c.logoUrl ?? null);
    } catch {
      this.config.set(CONFIG_POR_DEFECTO);
      fijarLogoEmpresa(null);
    } finally {
      this.cargada.set(true);
    }
  }

  async guardar(c: ConfigEmpresa) {
    const datos = { ...c };
    delete datos.logo;
    delete datos.logoUrl;
    await this.api.put<void>('/empresas/actual/config', datos);
    this.config.update((x) => ({ ...structuredClone(c), logo: x.logo, logoUrl: x.logoUrl }));
  }

  /** Fija el logo ya subido (o lo quita con null) y recarga para obtener su enlace. */
  async guardarLogo(ruta: string | null) {
    await this.api.put<void>('/empresas/actual/logo', { ruta });
    await this.recargar();
  }
}
