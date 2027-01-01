import { Component, computed, HostListener, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { AuthService } from '../../core/auth/services/auth.service';
import { getConfig } from '../../core/config/runtime-config';
import { EmpresaActualService } from '../../core/empresa/services/empresa-actual.service';
import { VistaLogistica } from '../../core/vista/vista-logistica.service';
import { DatosEmpresa } from '../../modules/servicios/services/datos-empresa.service';
import { InstalarApp } from '../../shared/components/instalar-app/instalar-app';
import { veItem } from '../shell/menu';
import { BuscadorLogistica, type Destino } from './buscador/buscador';
import { CampanaLogistica } from './campana/campana';
import { MENU_LOGISTICA } from './menu-logistica';

/** Marco de la vista de Logística: menú unido al fondo, barra con buscador, tema y avisos. */
@Component({
  selector: 'app-shell-logistica',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, BuscadorLogistica, CampanaLogistica, InstalarApp],
  templateUrl: './shell-logistica.html',
  styleUrl: './shell-logistica.scss',
})
export class ShellLogistica {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly datos = inject(DatosEmpresa);
  protected readonly empresa = inject(EmpresaActualService);
  protected readonly vista = inject(VistaLogistica);

  protected readonly entorno = getConfig().entorno;
  /** Menú abierto en el celular. */
  protected readonly abierto = signal(false);
  protected readonly cerrados = signal<ReadonlySet<string>>(new Set());

  protected readonly nombre = computed(() => this.datos.yo().nombre);
  protected readonly variasEmpresas = computed(() => this.empresa.empresas().length > 1);

  protected readonly menu = computed(() => {
    this.empresa.actual();
    const marca = this.datos.persona(this.datos.yo().id)?.marcaAsistencia ?? true;
    return MENU_LOGISTICA.map((g) => ({
      ...g,
      items: g.items.filter((i) =>
        veItem(i, (a) => this.empresa.puede(a), this.empresa.esAdmin(), this.empresa.esDueno(), marca),
      ),
    })).filter((g) => g.items.length > 0);
  });

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );
  private readonly ruta = computed(() => this.url().split(/[?#]/)[0]);
  protected readonly enInicio = computed(() => this.ruta() === '/');
  /** Grupo del menú de la pantalla actual, para la barra. */
  protected readonly seccion = computed(
    () =>
      this.menu().find((g) => g.items.some((i) => i.ruta !== '/' && this.ruta().startsWith(i.ruta)))
        ?.titulo ?? '',
  );

  protected saludo(): string {
    const h = new Date().getHours();
    const s = h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches';
    const nombre = this.auth.nombre().split(' ')[0] || this.nombre().split(' ')[0];
    return nombre && nombre !== 'Tú' ? `${s}, ${nombre}` : s;
  }

  protected alternarGrupo(titulo: string) {
    this.cerrados.update((c) => {
      const s = new Set(c);
      if (!s.delete(titulo)) s.add(titulo);
      return s;
    });
  }

  /** Abre una pantalla aunque ya se esté en ella: las vistas leen sus parámetros al crearse. */
  protected async ir(d: Destino) {
    if (this.ruta() === d.ruta) await this.router.navigateByUrl('/', { skipLocationChange: true });
    await this.router.navigate([d.ruta], { queryParams: d.params ?? {} });
  }

  protected async salir() {
    await this.auth.salir();
    this.empresa.limpiar();
    await this.router.navigateByUrl('/login');
  }

  @HostListener('document:keydown.escape')
  protected cerrarMenu() {
    this.abierto.set(false);
  }
}
