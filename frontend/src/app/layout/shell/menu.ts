import type { Area } from '../../core/permisos/areas';

export interface ItemMenu {
  etiqueta: string;
  icono: string;
  ruta: string;
  /** Área necesaria para verlo. Sin área: lo ve todo miembro. */
  area?: Area;
  /** Otras áreas que también lo ven. */
  otras?: Area[];
  /** Se oculta a quien tiene esta área (ya lo tiene en su propio grupo). */
  sinArea?: Area;
  /** Solo dueño y admin. */
  soloAdmin?: boolean;
  /** Solo el dueño (CEO). */
  soloDueno?: boolean;
  /** Activo solo con la ruta exacta (no con sus hijas). */
  exacta?: boolean;
  /** Se oculta a quien NO marca asistencia (un tercero, p. ej. el contador). */
  necesitaMarca?: boolean;
}
export interface GrupoMenu {
  titulo: string;
  items: ItemMenu[];
}

/**
 * Menú lateral. Cada persona solo ve lo de sus áreas (dueño y admin ven todo).
 * Al agregar un módulo nuevo: añádelo aquí con su área y su ruta en el *.routes.ts del módulo.
 */
/** ¿La persona ve este ítem? (puede responde por un área; dueño y admin, siempre sí). */
export function veItem(
  i: ItemMenu,
  puede: (a: Area) => boolean,
  esAdmin: boolean,
  esDueno: boolean,
  marcaAsistencia = true,
): boolean {
  if (i.soloDueno) return esDueno;
  if (i.soloAdmin) return esAdmin;
  if (i.necesitaMarca && !marcaAsistencia) return false;
  const tieneArea = !i.area || [i.area, ...(i.otras ?? [])].some(puede);
  return tieneArea && !(i.sinArea && puede(i.sinArea));
}

export const MENU: GrupoMenu[] = [
  {
    titulo: 'General',
    items: [{ etiqueta: 'Inicio', icono: 'pi pi-home', ruta: '/' }],
  },
  {
    // Lo que usa cualquier empleado, sin importar su área. (El filtro por "marca asistencia"
    // —para que a un tercero, p. ej. el contador, no le aparezca— se agrega con el dato nuevo.)
    titulo: 'Mi espacio',
    items: [
      { etiqueta: 'Marcar asistencia', icono: 'pi pi-mobile', ruta: '/personal/marcar', necesitaMarca: true },
      { etiqueta: 'Mis viáticos', icono: 'pi pi-wallet', ruta: '/rendiciones', exacta: true },
      { etiqueta: 'Guías de remisión', icono: 'pi pi-truck', ruta: '/guias', sinArea: 'logistica' },
    ],
  },
  {
    titulo: 'Ventas',
    items: [
      {
        etiqueta: 'Panel de ventas',
        icono: 'pi pi-th-large',
        ruta: '/ventas',
        area: 'comercial',
        otras: ['ventas'],
        exacta: true,
      },
      {
        etiqueta: 'Cotizaciones',
        icono: 'pi pi-file-edit',
        ruta: '/ventas/cotizaciones',
        area: 'comercial',
        otras: ['ventas'],
      },
      {
        etiqueta: 'Catálogo y stock',
        icono: 'pi pi-box',
        ruta: '/ventas/catalogo',
        area: 'comercial',
        otras: ['ventas'],
      },
      {
        etiqueta: 'Clientes',
        icono: 'pi pi-users',
        ruta: '/ventas/clientes',
        area: 'comercial',
        otras: ['ventas'],
      },
      {
        etiqueta: 'Mejores clientes',
        icono: 'pi pi-star',
        ruta: '/ventas/mejores-clientes',
        area: 'ventas',
      },
      {
        etiqueta: 'Registro de cotizaciones',
        icono: 'pi pi-chart-bar',
        ruta: '/ventas/registro-cotizaciones',
        area: 'ventas',
      },
    ],
  },
  {
    titulo: 'Finanzas',
    items: [
      {
        etiqueta: 'Panel de finanzas',
        icono: 'pi pi-th-large',
        ruta: '/finanzas',
        area: 'finanzas',
        exacta: true,
      },
      {
        etiqueta: 'Clientes y proveedores',
        icono: 'pi pi-users',
        ruta: '/finanzas/terceros',
        area: 'administracion',
      },
      {
        etiqueta: 'Caja y bancos',
        icono: 'pi pi-wallet',
        ruta: '/finanzas/caja-bancos',
        area: 'finanzas',
        otras: ['caja'],
      },
      {
        etiqueta: 'Transferencias',
        icono: 'pi pi-arrow-right-arrow-left',
        ruta: '/finanzas/transferencias',
        area: 'finanzas',
      },
      {
        etiqueta: 'Facturación electrónica',
        icono: 'pi pi-file-check',
        ruta: '/finanzas/facturacion',
        area: 'ventas',
      },
      {
        etiqueta: 'Ventas',
        icono: 'pi pi-arrow-up-right',
        ruta: '/finanzas/ventas',
        area: 'ventas',
      },
      {
        etiqueta: 'Compras',
        icono: 'pi pi-arrow-down-left',
        ruta: '/finanzas/compras',
        area: 'contabilidad',
      },
      {
        etiqueta: 'Cuentas por cobrar',
        icono: 'pi pi-inbox',
        ruta: '/finanzas/cuentas-cobrar',
        area: 'finanzas',
      },
      {
        etiqueta: 'Cuentas por pagar',
        icono: 'pi pi-send',
        ruta: '/finanzas/cuentas-pagar',
        area: 'finanzas',
      },
      {
        etiqueta: 'Viáticos y rendiciones',
        icono: 'pi pi-wallet',
        ruta: '/rendiciones/revision',
        area: 'finanzas',
      },
    ],
  },
  {
    titulo: 'Contabilidad',
    items: [
      {
        etiqueta: 'Asientos y libros',
        icono: 'pi pi-book',
        ruta: '/contabilidad',
        area: 'contabilidad',
      },
      {
        etiqueta: 'Facturación electrónica',
        icono: 'pi pi-file-check',
        ruta: '/finanzas/facturacion',
        area: 'contabilidad',
        sinArea: 'ventas',
      },
      { etiqueta: 'Reportes', icono: 'pi pi-chart-bar', ruta: '/reportes', area: 'contabilidad' },
      {
        etiqueta: 'Rendiciones por revisar',
        icono: 'pi pi-inbox',
        ruta: '/rendiciones/revision',
        area: 'contabilidad',
      },
    ],
  },
  {
    titulo: 'Almacén y logística',
    items: [
      {
        etiqueta: 'Panel de almacén',
        icono: 'pi pi-th-large',
        ruta: '/logistica',
        area: 'logistica',
        exacta: true,
      },
      {
        etiqueta: 'Inventario',
        icono: 'pi pi-box',
        ruta: '/logistica/inventario',
        area: 'logistica',
      },
      {
        etiqueta: 'Llegadas',
        icono: 'pi pi-download',
        ruta: '/logistica/llegadas',
        area: 'logistica',
      },
      { etiqueta: 'Salidas', icono: 'pi pi-upload', ruta: '/logistica/salidas', area: 'logistica' },
      {
        etiqueta: 'Guías de remisión',
        icono: 'pi pi-file-export',
        ruta: '/logistica/guias',
        area: 'logistica',
      },
      {
        etiqueta: 'Órdenes de compra',
        icono: 'pi pi-file-edit',
        ruta: '/logistica/ordenes-compra',
        area: 'logistica',
      },
      {
        // Solo ver (permiso puntual "Órdenes"); Logística usa la de arriba, con edición.
        etiqueta: 'Órdenes de compra',
        icono: 'pi pi-file-edit',
        ruta: '/ordenes-compra',
        area: 'ordenes',
        sinArea: 'logistica',
      },
      {
        etiqueta: 'Proveedores',
        icono: 'pi pi-truck',
        ruta: '/logistica/proveedores',
        area: 'logistica',
      },
      {
        etiqueta: 'Almacenes',
        icono: 'pi pi-warehouse',
        ruta: '/logistica/almacenes',
        area: 'logistica',
      },
    ],
  },
  {
    titulo: 'Servicios y proyectos',
    items: [
      {
        etiqueta: 'Panel de coordinación',
        icono: 'pi pi-briefcase',
        ruta: '/proyectos',
        area: 'ventas',
        exacta: true,
      },
      {
        etiqueta: 'Cotizaciones',
        icono: 'pi pi-file-edit',
        ruta: '/proyectos/cotizaciones',
        area: 'ventas',
      },
    ],
  },
  {
    titulo: 'Área técnica',
    items: [
      { etiqueta: 'Servicios y equipos', icono: 'pi pi-wrench', ruta: '/servicios', area: 'tecnica' },
    ],
  },
  {
    titulo: 'Personal (RR.HH.)',
    items: [
      { etiqueta: 'Asistencia', icono: 'pi pi-id-card', ruta: '/personal', area: 'personal', exacta: true },
      {
        etiqueta: 'Informe de asistencia',
        icono: 'pi pi-chart-bar',
        ruta: '/personal/informe',
        area: 'personal',
      },
    ],
  },
  {
    titulo: 'Sistema',
    items: [
      { etiqueta: 'Equipo y accesos', icono: 'pi pi-users', ruta: '/equipo', soloDueno: true },
      { etiqueta: 'Configuración', icono: 'pi pi-cog', ruta: '/configuracion', soloAdmin: true },
    ],
  },
];
