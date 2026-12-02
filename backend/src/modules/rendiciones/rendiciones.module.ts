import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { datosOError, Empresa, RequiereEmpresa, Usuario, type EmpresaActual, type UsuarioActual } from '../../common/index.js';
import { SupabaseService } from '../../database/supabase/supabase.service.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
type Fila = Record<string, unknown>;

// ─── DTOs ─────────────────────────────────────────────────────────
export class CrearEntregaDto {
  @ApiProperty() @IsUUID() trabajadorId!: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^(\d{8})?$/, { message: 'El DNI tiene 8 dígitos' }) trabajadorDni?: string;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(200) @Transform(recortar) motivo!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) @Transform(recortar) destino?: string;
  @ApiProperty() @Matches(FECHA) desde!: string;
  @ApiProperty() @Matches(FECHA) hasta!: string;
  @ApiProperty({ enum: ['PEN', 'USD'] }) @IsIn(['PEN', 'USD']) moneda!: 'PEN' | 'USD';
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0.001) tipoCambio?: number;
  @ApiProperty({ description: '0 si el trabajador pone el dinero y luego se le reembolsa' }) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) monto!: number;
  @ApiPropertyOptional() @IsOptional() @IsUUID() cuentaId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(FECHA) fecha?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['efectivo', 'transferencia', 'deposito', 'yape_plin', 'otro']) medio?: string;
}

export class GastoDto {
  @ApiProperty() @Matches(FECHA) fecha!: string;
  @ApiProperty({ enum: ['alimentacion', 'alojamiento', 'transporte', 'movilidad', 'otros'] })
  @IsIn(['alimentacion', 'alojamiento', 'transporte', 'movilidad', 'otros'])
  categoria!: string;
  @ApiProperty({ enum: ['01', '03', '12', 'DJ'] }) @IsIn(['01', '03', '12', 'DJ']) tipoDoc!: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^$|^(10|15|17|20)\d{9}$/, { message: 'RUC inválido' }) ruc?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(150) @Transform(recortar) proveedor?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) @Transform(recortar) serieNumero?: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(200) @Transform(recortar) descripcion!: string;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) total!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) foto?: string;
  /** Movilidad: destino, dpto./código y N.° de proyecto (planilla de movilidad de SUNAT). */
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) @Transform(recortar) destino?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) @Transform(recortar) dpto?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) @Transform(recortar) proyecto?: string;
}

export class DniDto {
  @ApiProperty() @Matches(/^\d{8}$/, { message: 'El DNI tiene 8 dígitos' }) dni!: string;
}

export class RevisarGastoDto {
  @ApiProperty({ enum: ['aceptado', 'observado'] }) @IsIn(['aceptado', 'observado']) estado!: 'aceptado' | 'observado';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) @Transform(recortar) observacion?: string;
}

export class ComentarioDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(500) @Transform(recortar) comentario!: string;
}

export class AprobarDto {
  @ApiPropertyOptional() @IsOptional() @Matches(FECHA) fecha?: string;
}

export class LiquidarDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() cuentaId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(FECHA) fecha?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['efectivo', 'transferencia', 'deposito', 'yape_plin', 'otro']) medio?: string;
}

// ─── Conversión ───────────────────────────────────────────────────
const num = (v: unknown) => Number(v ?? 0);

export function aEntrega(f: Fila) {
  const gastos = (f['rend_gastos'] as Fila[] | undefined) ?? [];
  const gastado = Math.round(gastos.reduce((s, g) => s + num(g['total']), 0) * 100) / 100;
  return {
    id: f['id'],
    numero: `REN-${String(f['numero']).padStart(4, '0')}`,
    trabajadorId: f['trabajador_id'],
    trabajadorDni: f['trabajador_dni'] ?? '',
    motivo: f['motivo'],
    destino: f['destino'],
    desde: f['desde'],
    hasta: f['hasta'],
    moneda: f['moneda'],
    tipoCambio: f['tipo_cambio'] === null ? null : num(f['tipo_cambio']),
    entregado: num(f['monto_entregado']),
    gastado,
    saldo: Math.round((num(f['monto_entregado']) - gastado) * 100) / 100,
    nGastos: gastos.length,
    nObservados: gastos.filter((g) => g['estado'] === 'observado').length,
    estado: f['estado'],
    comentario: f['comentario'],
    asientoId: f['asiento_id'] ?? null,
    creadoEn: f['creado_en'],
  };
}

export function aGasto(f: Fila) {
  return {
    id: f['id'],
    fecha: f['fecha'],
    categoria: f['categoria'],
    tipoDoc: f['tipo_doc'],
    ruc: f['ruc'],
    proveedor: f['proveedor'],
    serieNumero: f['serie_numero'],
    descripcion: f['descripcion'],
    total: num(f['total']),
    igv: num(f['igv']),
    foto: f['foto'] ?? null,
    estado: f['estado'],
    observacion: f['observacion'],
    destino: f['destino'] ?? '',
    dpto: f['dpto'] ?? '',
    proyecto: f['proyecto'] ?? '',
  };
}

const COLUMNAS = 'id, numero, trabajador_id, trabajador_dni, motivo, destino, desde, hasta, moneda, tipo_cambio, monto_entregado, estado, comentario, asiento_id, creado_en, rend_gastos(total, estado)';

@Injectable()
export class RendicionesService {
  constructor(private readonly supabase: SupabaseService) {}

  private db(u: UsuarioActual) {
    return this.supabase.paraUsuario(u.token);
  }

  /** "mias": solo las del usuario. "todas": las que RLS le deja ver (Finanzas/Contabilidad ven todas). */
  async listar(u: UsuarioActual, e: EmpresaActual, vista: string) {
    let q = this.db(u).from('rend_entregas').select(COLUMNAS).eq('empresa_id', e.id);
    if (vista !== 'todas') q = q.eq('trabajador_id', u.id);
    const r = await q.order('creado_en', { ascending: false }).limit(500);
    return ((datosOError(r) as unknown as Fila[] | null) ?? []).map(aEntrega);
  }

  async detalle(u: UsuarioActual, e: EmpresaActual, id: string) {
    const [en, ga] = await Promise.all([
      this.db(u).from('rend_entregas').select(COLUMNAS).eq('empresa_id', e.id).eq('id', id).maybeSingle(),
      this.db(u).from('rend_gastos').select('*').eq('empresa_id', e.id).eq('entrega_id', id).order('fecha').limit(1000),
    ]);
    const entrega = datosOError(en) as Fila | null;
    return entrega ? { ...aEntrega(entrega), gastos: ((datosOError(ga) as unknown as Fila[] | null) ?? []).map(aGasto) } : null;
  }

  private rpc(u: UsuarioActual, fn: string, args: Fila) {
    return this.db(u)
      .rpc(fn, args)
      .then((r) => datosOError(r));
  }

  crear(u: UsuarioActual, e: EmpresaActual, dto: CrearEntregaDto) {
    return this.rpc(u, 'rend_crear_entrega', { p_empresa: e.id, p_datos: dto });
  }
  async agregarGasto(u: UsuarioActual, e: EmpresaActual, id: string, dto: GastoDto) {
    return { id: await this.rpc(u, 'rend_agregar_gasto', { p_empresa: e.id, p_entrega: id, p_datos: dto }) };
  }
  async quitarGasto(u: UsuarioActual, e: EmpresaActual, gastoId: string) {
    await this.rpc(u, 'rend_quitar_gasto', { p_empresa: e.id, p_gasto: gastoId });
  }
  async enviar(u: UsuarioActual, e: EmpresaActual, id: string) {
    await this.rpc(u, 'rend_enviar', { p_empresa: e.id, p_id: id });
  }
  async revisarGasto(u: UsuarioActual, e: EmpresaActual, gastoId: string, dto: RevisarGastoDto) {
    await this.rpc(u, 'rend_revisar_gasto', { p_empresa: e.id, p_gasto: gastoId, p_estado: dto.estado, p_observacion: dto.observacion ?? '' });
  }
  async observar(u: UsuarioActual, e: EmpresaActual, id: string, comentario: string) {
    await this.rpc(u, 'rend_observar', { p_empresa: e.id, p_id: id, p_comentario: comentario });
  }
  async aprobar(u: UsuarioActual, e: EmpresaActual, id: string, dto: AprobarDto) {
    return { asientoId: await this.rpc(u, 'rend_aprobar', { p_empresa: e.id, p_id: id, p_fecha: dto.fecha ?? null }) };
  }
  async guardarDni(u: UsuarioActual, e: EmpresaActual, id: string, dni: string) {
    await this.rpc(u, 'rend_guardar_dni', { p_empresa: e.id, p_id: id, p_dni: dni });
  }
  async liquidar(u: UsuarioActual, e: EmpresaActual, id: string, dto: LiquidarDto) {
    await this.rpc(u, 'rend_liquidar', { p_empresa: e.id, p_id: id, p_datos: dto });
  }
}

/**
 * Viáticos y rendición de cuentas. El trabajador registra SUS gastos; Finanzas entrega el dinero y
 * liquida; Contabilidad/Finanzas revisan y aprueban (asiento automático). Permisos en la base.
 */
@ApiTags('Rendiciones')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Empresa-Id', required: true, description: 'UUID de la empresa' })
@RequiereEmpresa()
@Controller({ path: 'rendiciones', version: '1' })
export class RendicionesController {
  constructor(private readonly r: RendicionesService) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Query('vista') vista: string) {
    return this.r.listar(u, e, vista);
  }

  @Get(':id')
  detalle(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.r.detalle(u, e, id);
  }

  @Post()
  crear(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: CrearEntregaDto) {
    return this.r.crear(u, e, dto);
  }

  @Post(':id/gastos')
  agregarGasto(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GastoDto) {
    return this.r.agregarGasto(u, e, id, dto);
  }

  @Delete('gastos/:gastoId')
  @HttpCode(204)
  quitarGasto(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('gastoId', ParseUUIDPipe) gastoId: string) {
    return this.r.quitarGasto(u, e, gastoId);
  }

  @Post(':id/enviar')
  @HttpCode(204)
  enviar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.r.enviar(u, e, id);
  }

  @Post('gastos/:gastoId/revisar')
  @HttpCode(204)
  revisar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('gastoId', ParseUUIDPipe) gastoId: string, @Body() dto: RevisarGastoDto) {
    return this.r.revisarGasto(u, e, gastoId, dto);
  }

  @Post(':id/observar')
  @HttpCode(204)
  observar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ComentarioDto) {
    return this.r.observar(u, e, id, dto.comentario);
  }

  @Post(':id/aprobar')
  aprobar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AprobarDto) {
    return this.r.aprobar(u, e, id, dto);
  }

  @Post(':id/dni')
  @HttpCode(204)
  guardarDni(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DniDto) {
    return this.r.guardarDni(u, e, id, dto.dni);
  }

  @Post(':id/liquidar')
  @HttpCode(204)
  liquidar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LiquidarDto) {
    return this.r.liquidar(u, e, id, dto);
  }
}

@Module({ controllers: [RendicionesController], providers: [RendicionesService] })
export class RendicionesModule {}
