import { Component, computed, effect, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { filter, map, startWith } from 'rxjs';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import type { Area } from '../../../../core/permisos/areas';
import { FinanzasStore } from '../../../finanzas/services/finanzas-store.service';

interface Pestana {
  ruta: string;
  etiqueta: string;
  icono: string;
  /** Áreas que la ven (vacío = todo el que entra al módulo). */
  areas: Area[];
  exacta?: boolean;
}

/**
 * Módulo Ventas: lo que necesita quien vende, en un solo lugar. El vendedor (área "comercial")
 * ve Panel, Cotizaciones, Catálogo y Clientes. Las ventas registradas y la facturación
 * electrónica son las mismas pantallas de Finanzas y solo las ve quien ya tiene ese acceso.
 */
@Component({
  selector: 'app-ventas',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ConfirmDialogModule],
  providers: [ConfirmationService],
  templateUrl: './ventas.html',
})
export class Ventas {
  private readonly router = inject(Router);
  private readonly empresa = inject(EmpresaActualService);
  private readonly finanzas = inject(FinanzasStore);

  private readonly todas: Pestana[] = [
    { ruta: '/ventas', etiqueta: 'Panel', icono: 'pi pi-th-large', areas: [], exacta: true },
    { ruta: '/ventas/cotizaciones', etiqueta: 'Cotizaciones', icono: 'pi pi-file-edit', areas: [] },
    { ruta: '/ventas/catalogo', etiqueta: 'Catálogo y stock', icono: 'pi pi-box', areas: [] },
    { ruta: '/ventas/clientes', etiqueta: 'Clientes', icono: 'pi pi-users', areas: [] },
    {
      ruta: '/ventas/mejores-clientes',
      etiqueta: 'Mejores clientes',
      icono: 'pi pi-star',
      areas: ['ventas'],
    },
    {
      ruta: '/ventas/registro',
      etiqueta: 'Ventas registradas',
      icono: 'pi pi-arrow-up-right',
      areas: ['ventas'],
    },
    {
      ruta: '/ventas/facturacion',
      etiqueta: 'Facturación electrónica',
      icono: 'pi pi-file-check',
      areas: ['ventas', 'contabilidad', 'finanzas'],
    },
  ];

  protected readonly pestanas = computed(() => {
    this.empresa.actual();
    return this.todas.filter((p) => !p.areas.length || p.areas.some((a) => this.empresa.puede(a)));
  });

  /** Título y subtítulo de la vista hija actual (data de la ruta). */
  private readonly datos = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      startWith(null),
      map(() => {
        let r = this.router.routerState.snapshot.root;
        while (r.firstChild) r = r.firstChild;
        return (r.data ?? {}) as { titulo?: string; sub?: string };
      }),
    ),
    { initialValue: {} as { titulo?: string; sub?: string } },
  );
  protected readonly titulo = computed(() => this.datos().titulo ?? 'Ventas');
  protected readonly sub = computed(() => this.datos().sub ?? '');

  constructor() {
    // Clientes (y, para quien tiene acceso, cuentas y resumen): cambian con la empresa
    effect(() => {
      this.empresa.id();
      this.finanzas.limpiar();
      void this.finanzas.asegurar();
    });
  }
}
