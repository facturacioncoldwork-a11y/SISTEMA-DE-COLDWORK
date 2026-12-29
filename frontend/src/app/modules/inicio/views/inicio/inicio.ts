import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/auth/services/auth.service';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { AREAS, NOMBRE_ROL, veTodo } from '../../../../core/permisos/areas';
import { MENU, veItem } from '../../../../layout/shell/menu';
import { Contador } from '../../../../shared/components/contador/contador';
import type { OrdenCompra, ResumenLogistica } from '../../../logistica/models/logistica.model';
import { colorLlegada, seguimiento } from '../../../logistica/models/plazos';
import { OrdenesCompraService } from '../../../logistica/services/ordenes-compra.service';
import { ProductosService } from '../../../logistica/services/productos.service';

/**
 * Descripción e ícono de cada sección del menú en Inicio. Las claves son los títulos del MENÚ
 * lateral (ver menu.ts). Si se agrega un grupo nuevo al menú y falta aquí, igual aparece en Inicio
 * con un ícono por defecto (grupos() ya no lo descarta): así no vuelve a quedar desincronizado.
 */
const INFO_GRUPO: Record<string, { descripcion: string; icono: string }> = {
  'Mi espacio': { descripcion: 'Asistencia, viáticos y guías de remisión', icono: 'pi pi-user' },
  Ventas: { descripcion: 'Cotizaciones, catálogo con stock y clientes', icono: 'pi pi-tag' },
  Finanzas: {
    descripcion: 'Caja y bancos, ventas, compras, cobros y pagos',
    icono: 'pi pi-wallet',
  },
  Contabilidad: { descripcion: 'Asientos, libros y estados financieros', icono: 'pi pi-book' },
  'Almacén y logística': {
    descripcion: 'Inventario, llegadas, salidas y órdenes de compra',
    icono: 'pi pi-box',
  },
  'Servicios y proyectos': {
    descripcion: 'Cotizaciones y coordinación de servicios y proyectos',
    icono: 'pi pi-briefcase',
  },
  'Área técnica': {
    descripcion: 'Servicios de refrigeración, equipos e informes técnicos',
    icono: 'pi pi-wrench',
  },
  'Personal (RR.HH.)': {
    descripcion: 'Asistencia del equipo e informes de planilla',
    icono: 'pi pi-id-card',
  },
  Sistema: { descripcion: 'Equipo, accesos y datos de la empresa', icono: 'pi pi-cog' },
};

/** Vista: INICIO. Saludo, indicadores en vivo, áreas y atajos (estilo sobrio). */
@Component({
  selector: 'app-inicio',
  imports: [DatePipe, RouterLink, Contador],
  templateUrl: './inicio.html',
  styleUrl: './inicio.scss',
})
export class Inicio implements OnInit {
  private readonly auth = inject(AuthService);
  protected readonly empresa = inject(EmpresaActualService);
  private readonly productosApi = inject(ProductosService);
  private readonly ocApi = inject(OrdenesCompraService);

  protected readonly nombreRol = NOMBRE_ROL;
  protected readonly ahora = signal(new Date());
  protected readonly resumen = signal<ResumenLogistica | null>(null);
  protected readonly ordenes = signal<OrdenCompra[]>([]);
  protected readonly colorLlegada = colorLlegada;

  protected readonly nombre = computed(() => {
    return this.auth.nombre().split(' ')[0];
  });

  /** Saludo según la hora. */
  protected readonly saludo = computed(() => {
    const h = this.ahora().getHours();
    return h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches';
  });

  protected readonly esDueno = computed(() => this.empresa.rol() === 'dueno');
  protected readonly logistica = computed(() => {
    this.empresa.actual();
    return this.empresa.puede('logistica');
  });

  /** Las mismas secciones del menú, solo con lo que la persona puede abrir (sin "General": es Inicio). */
  protected readonly grupos = computed(() => {
    this.empresa.actual();
    return MENU.filter((g) => g.titulo !== 'General')
      .map((g) => ({
        titulo: g.titulo,
        descripcion: INFO_GRUPO[g.titulo]?.descripcion ?? '',
        icono: INFO_GRUPO[g.titulo]?.icono ?? g.items[0]?.icono ?? 'pi pi-th-large',
        items: g.items.filter((i) =>
          veItem(i, (a) => this.empresa.puede(a), this.empresa.esAdmin(), this.empresa.esDueno()),
        ),
      }))
      .filter((g) => g.items.length > 0);
  });
  protected readonly misAreas = computed(() => {
    const e = this.empresa.actual();
    return !e || veTodo(e.rol)
      ? 'todas las áreas'
      : AREAS.filter((a) => this.empresa.puede(a.clave))
          .map((a) => a.nombre)
          .join(', ') || 'ninguna todavía';
  });

  /** En camino, lo más urgente primero. */
  protected readonly proximas = computed(() =>
    this.ordenes()
      .filter((o) => o.estado === 'enviada' || o.estado === 'parcial')
      .map((o) => ({ o, s: seguimiento(o) }))
      .sort((a, b) => (a.o.entregaHasta ?? '9999').localeCompare(b.o.entregaHasta ?? '9999'))
      .slice(0, 4),
  );
  protected readonly atrasadas = computed(
    () => this.proximas().filter((x) => x.s.llegada === 'atrasada').length,
  );

  constructor() {
    const reloj = setInterval(() => this.ahora.set(new Date()), 30_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(reloj);
    });
  }

  async ngOnInit() {
    await this.empresa.asegurar().catch(() => []);
    if (!this.empresa.puede('logistica')) return;
    const [r, o] = await Promise.allSettled([this.productosApi.resumen(), this.ocApi.listar()]);
    if (r.status === 'fulfilled') this.resumen.set(r.value);
    if (o.status === 'fulfilled') this.ordenes.set(o.value);
  }
}
