import type { Area, Rol } from '../../../common/index.js';

/** Entidad `public.miembros`: usuario ↔ empresa con su rol y sus áreas. */
export class MiembroEntity {
  empresa_id!: string;
  usuario_id!: string;
  rol!: Rol;
  areas!: Area[];
  activo!: boolean;
  /** Marca asistencia (planilla). Un tercero, p. ej. el contador, va en false. */
  marca_asistencia!: boolean;
  /** Trabaja en campo / viaja: puede marcar desde la obra. No depende del área. */
  trabajo_campo!: boolean;
  creado_en!: string;
}
