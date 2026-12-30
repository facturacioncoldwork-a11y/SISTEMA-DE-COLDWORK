/**
 * Áreas de trabajo (igual al enum `area_empresa` de Postgres y `Area` del backend).
 * El dueño asigna a cada persona una o varias. Dueño y admin ven todas.
 */
export type Area =
  | 'administracion'
  | 'contabilidad'
  | 'finanzas'
  | 'caja'
  | 'ventas'
  | 'comercial'
  | 'logistica'
  | 'tecnica'
  | 'personal'
  | 'guias'
  | 'ordenes';

export type Rol = 'dueno' | 'admin' | 'contador' | 'trabajador';

/** Bloques para ordenar las áreas en la pantalla de accesos. */
export type GrupoArea = 'comercial' | 'finanzas' | 'operaciones' | 'rrhh' | 'gestion';

export interface InfoArea {
  clave: Area;
  nombre: string;
  descripcion: string;
  icono: string;
  /** Bloque en el que se agrupa (las puntuales van en su propia sección). */
  grupo?: GrupoArea;
  /** Permiso acotado de solo ver/revisar algo concreto, aparte de las áreas de trabajo. */
  puntual?: boolean;
}

/** Títulos y orden de los bloques de áreas en la pantalla de accesos. */
export const GRUPOS_AREA: readonly { clave: GrupoArea; titulo: string }[] = [
  { clave: 'comercial', titulo: 'Comercial' },
  { clave: 'finanzas', titulo: 'Finanzas' },
  { clave: 'operaciones', titulo: 'Operaciones' },
  { clave: 'rrhh', titulo: 'Personal (RR.HH.)' },
  { clave: 'gestion', titulo: 'Administración' },
];

/** Catálogo para pantallas (Equipo) y menú. El orden es el que se muestra. */
export const AREAS: readonly InfoArea[] = [
  {
    clave: 'ventas',
    nombre: 'Ventas y coordinación',
    descripcion: 'Cotizaciones, ventas y coordinación de servicios y proyectos',
    icono: 'pi pi-shopping-cart',
    grupo: 'comercial',
  },
  {
    clave: 'comercial',
    nombre: 'Vendedor',
    descripcion: 'Solo vende: cotiza, consulta stock y registra clientes',
    icono: 'pi pi-tag',
    grupo: 'comercial',
  },
  {
    clave: 'finanzas',
    nombre: 'Finanzas',
    descripcion: 'Caja, bancos, cuentas por cobrar y pagar',
    icono: 'pi pi-wallet',
    grupo: 'finanzas',
  },
  {
    clave: 'caja',
    nombre: 'Caja',
    descripcion: 'Solo caja y bancos: saldos y registrar cobros, pagos y transferencias',
    icono: 'pi pi-money-bill',
    grupo: 'finanzas',
  },
  {
    clave: 'contabilidad',
    nombre: 'Contabilidad',
    descripcion: 'Asientos, libros y reportes',
    icono: 'pi pi-book',
    grupo: 'finanzas',
  },
  {
    clave: 'logistica',
    nombre: 'Logística',
    descripcion: 'Compras e inventario',
    icono: 'pi pi-box',
    grupo: 'operaciones',
  },
  {
    clave: 'tecnica',
    nombre: 'Área técnica',
    descripcion: 'Servicios de refrigeración y mantenimiento',
    icono: 'pi pi-wrench',
    grupo: 'operaciones',
  },
  {
    clave: 'personal',
    nombre: 'Personal',
    descripcion: 'Asistencia y planilla',
    icono: 'pi pi-id-card',
    grupo: 'rrhh',
  },
  {
    clave: 'administracion',
    nombre: 'Administración',
    descripcion: 'Clientes, proveedores y datos generales',
    icono: 'pi pi-briefcase',
    grupo: 'gestion',
  },
  {
    clave: 'guias',
    nombre: 'Guías de remisión',
    descripcion: 'Ver y revisar las guías sin ser de Logística',
    icono: 'pi pi-truck',
    puntual: true,
  },
  {
    clave: 'ordenes',
    nombre: 'Órdenes (compra y servicio)',
    descripcion: 'Solo ver las órdenes, sin editarlas',
    icono: 'pi pi-file-edit',
    puntual: true,
  },
];

export const NOMBRE_ROL: Record<Rol, string> = {
  dueno: 'Dueño',
  admin: 'Administrador',
  contador: 'Contador',
  trabajador: 'Trabajador',
};

export function nombreArea(a: Area): string {
  return AREAS.find((x) => x.clave === a)?.nombre ?? a;
}

/** Dueño y admin entran a todo. */
export function veTodo(rol: Rol | null | undefined): boolean {
  return rol === 'dueno' || rol === 'admin';
}
