import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';
import { EmpresaActualService } from '../../core/empresa/services/empresa-actual.service';
import { DatosEmpresa } from '../../modules/servicios/services/datos-empresa.service';
import { getConfig } from '../../core/config/runtime-config';
import { Logo } from '../../shared/components/logo/logo';
import { MenuCuenta } from '../../shared/components/menu-cuenta/menu-cuenta';
import { VistaLogistica } from '../../core/vista/vista-logistica.service';
import { ShellLogistica } from '../shell-logistica/shell-logistica';
import { MENU, veItem } from './menu';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ButtonModule, Logo, MenuCuenta, ShellLogistica],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell implements OnInit {
  protected readonly empresa = inject(EmpresaActualService);
  /** Quien solo trabaja en Logística usa la vista nueva; el resto sigue con la de siempre. */
  protected readonly vista = inject(VistaLogistica);
  private readonly datos = inject(DatosEmpresa);
  private readonly router = inject(Router);
  private readonly avisos = inject(MessageService);

  protected readonly entorno = getConfig().entorno;
  protected readonly abierto = signal(false);

  /** Menú filtrado: cada persona ve solo sus áreas; los grupos vacíos se ocultan. */
  protected readonly menu = computed(() => {
    this.empresa.actual(); // recalcula al cambiar de empresa
    // ¿El usuario marca asistencia? Un tercero (p. ej. el contador) no ve "Marcar asistencia".
    const marca = this.datos.persona(this.datos.yo().id)?.marcaAsistencia ?? true;
    return MENU.map((g) => ({
      ...g,
      items: g.items.filter((i) =>
        veItem(i, (a) => this.empresa.puede(a), this.empresa.esAdmin(), this.empresa.esDueno(), marca),
      ),
    })).filter((g) => g.items.length > 0);
  });

  async ngOnInit() {
    try {
      const lista = await this.empresa.asegurar();
      // Cuenta nueva sin empresa → pantalla "Crea tu empresa"
      if (lista.length === 0 && !this.router.url.startsWith('/empresa/nueva')) {
        await this.router.navigateByUrl('/empresa/nueva');
      }
    } catch (e) {
      const sinApi = e instanceof HttpErrorResponse && e.status === 0;
      this.avisos.add({
        severity: 'warn',
        summary: sinApi ? 'API sin conexión' : 'No se pudieron cargar tus empresas',
        detail: sinApi
          ? 'Revisa que la API (NestJS) esté encendida.'
          : ((e as HttpErrorResponse)?.error?.message as string | undefined),
        life: 6000,
      });
    }
  }
}
