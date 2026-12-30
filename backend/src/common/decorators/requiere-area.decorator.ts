import { applyDecorators, SetMetadata } from '@nestjs/common';
import type { Area } from '../enums/area.enum.js';
import { RequiereEmpresa } from './requiere-empresa.decorator.js';

export const AREA_REQUERIDA = 'coldwork:area';

/**
 * La ruta pertenece a un área (ej. Ventas). Exige ser miembro de la empresa y
 * tener alguna de esas áreas asignada; dueño y admin pasan siempre.
 * Con varias áreas, basta con tener una (OR).
 *
 * @example @RequiereArea(Area.Ventas)
 * @example @RequiereArea(Area.Logistica, Area.Ordenes)
 */
export const RequiereArea = (...areas: Area[]) => applyDecorators(RequiereEmpresa(), SetMetadata(AREA_REQUERIDA, areas));
