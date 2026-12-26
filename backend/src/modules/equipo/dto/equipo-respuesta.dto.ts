import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Area, Rol } from '../../../common/index.js';
import type { FilaEquipo, InvitacionEntity } from '../entities/invitacion.entity.js';

/** Persona que ya es parte de la empresa. */
export class MiembroDto {
  @ApiProperty({ format: 'uuid' }) usuarioId!: string;
  @ApiProperty() nombre!: string;
  @ApiProperty() correo!: string;
  @ApiProperty({ enum: Rol }) rol!: Rol;
  @ApiProperty({ enum: Area, isArray: true }) areas!: Area[];
  @ApiProperty() activo!: boolean;
  @ApiProperty({ description: 'Marca asistencia (planilla). Un tercero, p. ej. el contador, va en false.' })
  marcaAsistencia!: boolean;
  @ApiProperty({ description: 'Trabaja en campo / viaja: puede marcar desde la obra.' })
  trabajoCampo!: boolean;
  @ApiPropertyOptional({ nullable: true, type: String, description: 'Código del vendedor en el número de cotización (p. ej. YCG).' })
  codCotizacion!: string | null;
  @ApiProperty() desde!: string;

  static desde(f: FilaEquipo): MiembroDto {
    return {
      usuarioId: f.usuario_id,
      nombre: f.nombre,
      correo: f.correo,
      rol: f.rol,
      areas: f.areas ?? [],
      activo: f.activo,
      marcaAsistencia: f.marca_asistencia ?? true,
      trabajoCampo: f.trabajo_campo ?? false,
      codCotizacion: f.cod_cotizacion ?? null,
      desde: f.creado_en,
    };
  }
}

/** Invitación que aún no se acepta (la persona no ha entrado con ese correo). */
export class InvitacionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() correo!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) nombre!: string | null;
  @ApiProperty({ enum: Rol }) rol!: Rol;
  @ApiProperty({ enum: Area, isArray: true }) areas!: Area[];
  @ApiProperty() creadaEn!: string;

  static desde(e: InvitacionEntity): InvitacionDto {
    return {
      id: e.id,
      correo: e.correo,
      nombre: e.nombre,
      rol: e.rol,
      areas: e.areas ?? [],
      creadaEn: e.creado_en,
    };
  }
}

/** GET /api/v1/equipo */
export class EquipoDto {
  @ApiProperty({ type: [MiembroDto] }) miembros!: MiembroDto[];
  @ApiProperty({ type: [InvitacionDto] }) invitaciones!: InvitacionDto[];
}
