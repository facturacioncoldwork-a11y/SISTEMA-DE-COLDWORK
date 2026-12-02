import { Body, Controller, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { datosOError, Empresa, RequiereEmpresa, Rol, Usuario, type EmpresaActual, type UsuarioActual } from '../../common/index.js';
import { SupabaseService } from '../../database/supabase/supabase.service.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
type Fila = Record<string, unknown>;

// ─── DTOs ─────────────────────────────────────────────────────────
export class DestinatarioDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() terceroId?: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(150) @Transform(recortar) nombre!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(15) @Transform(recortar) documento?: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(60) @Transform(recortar) banco!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) @Transform(recortar) numero?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) @Transform(recortar) cci?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(11) @Transform(recortar) swift?: string;
  @ApiProperty({ enum: ['PEN', 'USD'] }) @IsIn(['PEN', 'USD']) moneda!: 'PEN' | 'USD';
  @ApiPropertyOptional() @IsOptional() @IsBoolean() activo?: boolean;
}

export class SolicitudDto {
  @ApiProperty({ enum: ['propia', 'terceros', 'interbancaria', 'exterior'] }) @IsIn(['propia', 'terceros', 'interbancaria', 'exterior']) tipo!: string;
  @ApiProperty() @IsUUID() cuentaOrigenId!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() cuentaDestinoId?: string;
  @ApiPropertyOptional({ type: DestinatarioDto }) @IsOptional() @IsObject() @ValidateNested() @Type(() => DestinatarioDto) destinatario?: DestinatarioDto;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) monto!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) comision?: number;
  @ApiPropertyOptional() @IsOptional() @IsUUID() comprobanteId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{3,8}$/, { message: 'Cuenta contable inválida' }) contrapartida?: string;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(200) @Transform(recortar) concepto!: string;
}

export class RechazoDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(300) @Transform(recortar) motivo!: string;
}

export class EjecucionDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(40) @Transform(recortar) referencia!: string;
  @ApiPropertyOptional() @IsOptional() @Matches(FECHA) fecha?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0.001) tipoCambio?: number;
}

export class FirmasDto {
  @ApiProperty({ minimum: 1, maximum: 2 }) @IsInt() @Min(1) @Max(2) firmas!: number;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) montoDosFirmas!: number;
}

// ─── Conversión ───────────────────────────────────────────────────
const num = (v: unknown) => Number(v ?? 0);

export function aTransferencia(f: Fila) {
  return {
    id: f['id'],
    numero: `TRF-${String(f['numero']).padStart(4, '0')}`,
    tipo: f['tipo'],
    cuentaOrigenId: f['cuenta_origen_id'],
    cuentaDestinoId: f['cuenta_destino_id'] ?? null,
    destinatario: f['destinatario'] ?? {},
    moneda: f['moneda'],
    monto: num(f['monto']),
    comision: num(f['comision']),
    comprobanteId: f['comprobante_id'] ?? null,
    contrapartida: f['contrapartida'] ?? null,
    concepto: f['concepto'],
    firmasRequeridas: num(f['firmas_requeridas']),
    firmas: (f['firmas'] as unknown[]) ?? [],
    estado: f['estado'],
    motivoRechazo: f['motivo_rechazo'],
    referenciaBanco: f['referencia_banco'],
    fechaEjecucion: f['fecha_ejecucion'] ?? null,
    solicitadoPor: f['solicitado_por'] ?? null,
    solicitadoNombre: f['solicitado_nombre'],
    creadoEn: f['creado_en'],
  };
}

export function aDestinatario(f: Fila) {
  return {
    id: f['id'],
    terceroId: f['tercero_id'] ?? null,
    nombre: f['nombre'],
    documento: f['documento'],
    banco: f['banco'],
    numero: f['numero'],
    cci: f['cci'],
    swift: f['swift'],
    moneda: f['moneda'],
    activo: f['activo'],
  };
}

@Injectable()
export class TransferenciasService {
  constructor(private readonly supabase: SupabaseService) {}

  private db(u: UsuarioActual) {
    return this.supabase.paraUsuario(u.token);
  }
  private async rpc(u: UsuarioActual, fn: string, args: Fila) {
    return datosOError(await this.db(u).rpc(fn, args));
  }

  async listar(u: UsuarioActual, e: EmpresaActual) {
    const r = await this.db(u).from('fin_transferencias').select('*').eq('empresa_id', e.id).order('creado_en', { ascending: false }).limit(500);
    return ((datosOError(r) as unknown as Fila[] | null) ?? []).map(aTransferencia);
  }
  async destinatarios(u: UsuarioActual, e: EmpresaActual) {
    const r = await this.db(u).from('fin_destinatarios').select('*').eq('empresa_id', e.id).order('nombre').limit(1000);
    return ((datosOError(r) as unknown as Fila[] | null) ?? []).map(aDestinatario);
  }
  async guardarDestinatario(u: UsuarioActual, e: EmpresaActual, id: string | null, dto: DestinatarioDto) {
    return { id: await this.rpc(u, 'fin_guardar_destinatario', { p_empresa: e.id, p_id: id, p_datos: dto }) };
  }
  solicitar(u: UsuarioActual, e: EmpresaActual, dto: SolicitudDto) {
    return this.rpc(u, 'fin_solicitar_transferencia', { p_empresa: e.id, p_datos: dto });
  }
  async firmar(u: UsuarioActual, e: EmpresaActual, id: string) {
    return { estado: await this.rpc(u, 'fin_firmar_transferencia', { p_empresa: e.id, p_id: id }) };
  }
  async rechazar(u: UsuarioActual, e: EmpresaActual, id: string, motivo: string) {
    await this.rpc(u, 'fin_rechazar_transferencia', { p_empresa: e.id, p_id: id, p_motivo: motivo });
  }
  async ejecutar(u: UsuarioActual, e: EmpresaActual, id: string, dto: EjecucionDto) {
    await this.rpc(u, 'fin_ejecutar_transferencia', { p_empresa: e.id, p_id: id, p_datos: dto });
  }
  async firmas(u: UsuarioActual, e: EmpresaActual) {
    const r = await this.db(u).from('empresa_config').select('trf_firmas, trf_monto_dos_firmas').eq('empresa_id', e.id).maybeSingle();
    const f = datosOError(r) as Fila | null;
    return { firmas: num(f?.['trf_firmas'] ?? 1), montoDosFirmas: num(f?.['trf_monto_dos_firmas'] ?? 0) };
  }
  async guardarFirmas(u: UsuarioActual, e: EmpresaActual, dto: FirmasDto) {
    await this.rpc(u, 'empresa_guardar_firmas', { p_empresa: e.id, p_firmas: dto.firmas, p_monto: dto.montoDosFirmas });
  }
}

/**
 * Transferencias con aprobación por firmas (como la banca empresarial). Finanzas solicita, el dueño
 * o un administrador autorizan, y al ejecutarse en el banco se registran en Caja con su asiento.
 * Los permisos los exige la base de datos.
 */
@ApiTags('Transferencias')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Empresa-Id', required: true, description: 'UUID de la empresa' })
@RequiereEmpresa()
@Controller({ path: 'transferencias', version: '1' })
export class TransferenciasController {
  constructor(private readonly t: TransferenciasService) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.t.listar(u, e);
  }

  @Get('destinatarios')
  destinatarios(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.t.destinatarios(u, e);
  }

  @Post('destinatarios')
  crearDestinatario(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: DestinatarioDto) {
    return this.t.guardarDestinatario(u, e, null, dto);
  }

  @Put('destinatarios/:id')
  editarDestinatario(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DestinatarioDto) {
    return this.t.guardarDestinatario(u, e, id, dto);
  }

  @Get('firmas')
  firmas(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.t.firmas(u, e);
  }

  @Put('firmas')
  @HttpCode(204)
  @RequiereEmpresa(Rol.Dueno, Rol.Admin)
  guardarFirmas(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: FirmasDto) {
    return this.t.guardarFirmas(u, e, dto);
  }

  @Post()
  solicitar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: SolicitudDto) {
    return this.t.solicitar(u, e, dto);
  }

  @Post(':id/firmar')
  firmar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.t.firmar(u, e, id);
  }

  @Post(':id/rechazar')
  @HttpCode(204)
  rechazar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RechazoDto) {
    return this.t.rechazar(u, e, id, dto.motivo);
  }

  @Post(':id/ejecutar')
  @HttpCode(204)
  ejecutar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EjecucionDto) {
    return this.t.ejecutar(u, e, id, dto);
  }
}

@Module({ controllers: [TransferenciasController], providers: [TransferenciasService] })
export class TransferenciasModule {}
