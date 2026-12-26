import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { Area } from '../../../common/index.js';
import { ROLES_ASIGNABLES, type RolAsignable } from './invitar.dto.js';

/** Body de PATCH /api/v1/equipo/miembros/:usuarioId (todo opcional). */
export class ActualizarMiembroDto {
  @ApiPropertyOptional({ enum: ROLES_ASIGNABLES })
  @IsOptional()
  @IsIn(ROLES_ASIGNABLES, { message: 'Rol inválido' })
  rol?: RolAsignable;

  @ApiPropertyOptional({ enum: Area, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(Area, { each: true, message: 'Área inválida' })
  areas?: Area[];

  @ApiPropertyOptional({ description: 'false = bloquea el acceso sin borrar a la persona' })
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @ApiPropertyOptional({ description: 'false = tercero (no marca asistencia, p. ej. el contador)' })
  @IsOptional()
  @IsBoolean()
  marcaAsistencia?: boolean;

  @ApiPropertyOptional({ description: 'true = trabaja en campo / viaja (puede marcar desde la obra)' })
  @IsOptional()
  @IsBoolean()
  trabajoCampo?: boolean;

  @ApiPropertyOptional({ description: 'Código del vendedor para numerar sus cotizaciones (1-8, letras/números). Se guarda en mayúsculas.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Length(1, 8, { message: 'El código debe tener entre 1 y 8 caracteres' })
  @Matches(/^[A-Z0-9]+$/, { message: 'El código solo admite letras y números' })
  codCotizacion?: string;
}
