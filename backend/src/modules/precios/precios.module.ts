import { Body, Controller, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';
import { datosOError, Empresa, RequiereEmpresa, Usuario, type EmpresaActual, type UsuarioActual } from '../../common/index.js';
import { SupabaseService } from '../../database/supabase/supabase.service.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Precio que dio un proveedor sin orden de compra (llamada, WhatsApp). */
export class RegistrarPrecioDto {
  @ApiProperty() @IsUUID() productoId!: string;
  @ApiProperty() @IsUUID() proveedorId!: string;
  @ApiProperty({ enum: ['PEN', 'USD'] }) @IsIn(['PEN', 'USD']) moneda!: 'PEN' | 'USD';
  @ApiProperty({ description: 'Precio unitario sin IGV' }) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) precio!: number;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) fecha?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) @Transform(recortar) nota?: string;
}

/** Texto a buscar: mínimo útil y tope para que la consulta siempre sea rápida. */
export function textoBusqueda(t: unknown): string {
  return typeof t === 'string' ? t.trim().replace(/\s+/g, ' ').slice(0, 120) : '';
}

@Injectable()
export class PreciosService {
  constructor(private readonly supabase: SupabaseService) {}

  async sugeridos(u: UsuarioActual, e: EmpresaActual, texto: string) {
    const t = textoBusqueda(texto);
    if (t.length < 3) return { compras: [], ventas: [] };
    return datosOError(await this.supabase.paraUsuario(u.token).rpc('precios_sugeridos', { p_empresa: e.id, p_texto: t }));
  }

  async historial(u: UsuarioActual, e: EmpresaActual, productoId: string) {
    return datosOError(await this.supabase.paraUsuario(u.token).rpc('historial_precios', { p_empresa: e.id, p_producto: productoId }));
  }

  async registrar(u: UsuarioActual, e: EmpresaActual, dto: RegistrarPrecioDto) {
    datosOError(await this.supabase.paraUsuario(u.token).rpc('registrar_precio_proveedor', { p_empresa: e.id, p_datos: dto }));
  }
}

/**
 * Memoria de precios: lo que cotizó cada proveedor (órdenes de compra y precios registrados a mano)
 * para sugerirlo al llenar cotizaciones y órdenes. Solo Logística o Ventas (lo exige la base).
 */
@ApiTags('Precios')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Empresa-Id', required: true, description: 'UUID de la empresa' })
@RequiereEmpresa()
@Controller({ path: 'precios', version: '1' })
export class PreciosController {
  constructor(private readonly precios: PreciosService) {}

  @Get('sugeridos')
  @ApiQuery({ name: 'texto', example: 'unidad condensadora 12hp' })
  sugeridos(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Query('texto') texto: string) {
    return this.precios.sugeridos(u, e, texto);
  }

  @Get('historial/:productoId')
  historial(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('productoId', ParseUUIDPipe) productoId: string) {
    return this.precios.historial(u, e, productoId);
  }

  @Post()
  @HttpCode(204)
  registrar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: RegistrarPrecioDto) {
    return this.precios.registrar(u, e, dto);
  }
}

@Module({ controllers: [PreciosController], providers: [PreciosService] })
export class PreciosModule {}
