/** Mismos valores que los enums `rol_empresa` y `area_empresa` de Postgres. */
export type Rol = 'dueno' | 'admin' | 'contador' | 'trabajador';
export type Area = 'administracion' | 'contabilidad' | 'finanzas' | 'ventas' | 'logistica' | 'tecnica' | 'personal';

/** GET /api/v1/empresas/mias */
export interface MiEmpresa {
  id: string;
  razonSocial: string;
  ruc: string | null;
  rol: Rol;
  /** Áreas asignadas (dueño y admin ven todas aunque esté vacío). */
  areas: Area[];
}

export function veTodo(rol: Rol | null | undefined): boolean {
  return rol === 'dueno' || rol === 'admin';
}
