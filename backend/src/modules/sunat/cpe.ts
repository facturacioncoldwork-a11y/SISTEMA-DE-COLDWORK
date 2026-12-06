import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { datosOError, Empresa, RequiereEmpresa, Rol, Usuario, type EmpresaActual, type UsuarioActual } from '../../common/index.js';
import type { Env } from '../../config/env.js';
import { SupabaseService } from '../../database/supabase/supabase.service.js';
import { leerCdr } from './cdr.js';
import { leerPfx } from './certificado.js';
import { descifrar } from './cifrado.js';
import { calcularItem } from './cpe-calculo.js';
import { consultarResumen, credencialesBeta, enviarComprobante, enviarResumen, FallaSunat, type CredencialesCpe } from './cpe-soap.js';
import { construirXmlBaja, construirXmlCpe, idBaja, type Afectacion, type BajaParaXml, type CpeParaXml, type ItemCpe, type TipoCpe } from './cpe-xml.js';
import { firmarXml } from './firma.js';
import { ErrorSunat } from './gre-api.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
type Fila = Record<string, unknown>;
const txt = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const num = (v: unknown): number => (v == null || v === '' ? 0 : Number(v));

// ─── DTOs ──────────────────────────────────────────────────────────
class ItemCpeDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(500) @Transform(recortar) descripcion!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) @Transform(recortar) codigo?: string;
  @ApiProperty() @IsString() @Matches(/^[A-Z0-9]{2,3}$/) unidad!: string;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(99_999_999) cantidad!: number;
  @ApiProperty({ description: 'Valor unitario sin IGV' }) @IsNumber({ maxDecimalPlaces: 6 }) @Min(0) @Max(999_999_999) valorUnitario!: number;
  @ApiProperty({ enum: ['10', '20', '30'] }) @IsIn(['10', '20', '30']) afectacion!: Afectacion;
}
class CuotaDto {
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) monto!: number;
  @ApiProperty() @Matches(/^\d{4}-\d{2}-\d{2}$/) fecha!: string;
}
class DetraccionDto {
  @ApiProperty() @Matches(/^\d{3}$/) codigo!: string;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100) porcentaje!: number;
}

export class CpeDto {
  @ApiProperty({ enum: ['01', '03', '07', '08'] }) @IsIn(['01', '03', '07', '08']) tipo!: TipoCpe;
  @ApiProperty() @IsUUID() terceroId!: string;
  @ApiProperty({ enum: ['PEN', 'USD'] }) @IsIn(['PEN', 'USD']) moneda!: 'PEN' | 'USD';
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(99) tipoCambio?: number;
  @ApiProperty({ type: [ItemCpeDto] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => ItemCpeDto) items!: ItemCpeDto[];
  @ApiPropertyOptional({ enum: ['contado', 'credito'] }) @IsOptional() @IsIn(['contado', 'credito']) formaPago?: 'contado' | 'credito';
  @ApiPropertyOptional({ type: [CuotaDto] }) @IsOptional() @IsArray() @ArrayMaxSize(36) @ValidateNested({ each: true }) @Type(() => CuotaDto) cuotas?: CuotaDto[];
  @ApiPropertyOptional({ type: DetraccionDto }) @IsOptional() @IsObject() @ValidateNested() @Type(() => DetraccionDto) detraccion?: DetraccionDto;
  @ApiPropertyOptional() @IsOptional() @IsUUID() referenciaId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^(\d{2})?$/) motivoCodigo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) @Transform(recortar) motivoTexto?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) @Transform(recortar) observaciones?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^7\d{1,7}$/) cuentaContable?: string;
}

export class BajaDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(100) @Transform(recortar) motivo!: string;
}

// ─── Conversión ───────────────────────────────────────────────────
const COLUMNAS =
  'id, tipo, serie, numero, fecha_emision, hora_emision, fecha_vencimiento, moneda, tipo_cambio, tercero_id, cliente, items, ' +
  'total_gravada, total_exonerada, total_inafecta, igv, total, forma_pago, cuotas, detraccion, referencia_id, motivo_codigo, ' +
  'motivo_texto, observaciones, cuenta_contable, estado, hash, sunat_codigo, sunat_mensaje, enviado_en, venta_id, venta_error, ' +
  'baja_motivo, creado_nombre, creado_en';

export function aCpe(f: Fila) {
  return {
    id: txt(f['id']),
    tipo: txt(f['tipo']) as TipoCpe,
    serie: txt(f['serie']),
    numero: f['numero'] == null ? null : Number(f['numero']),
    fechaEmision: txt(f['fecha_emision']) || null,
    horaEmision: txt(f['hora_emision']),
    fechaVencimiento: txt(f['fecha_vencimiento']) || null,
    moneda: (txt(f['moneda']) || 'PEN') as 'PEN' | 'USD',
    tipoCambio: f['tipo_cambio'] == null ? null : Number(f['tipo_cambio']),
    terceroId: txt(f['tercero_id']),
    cliente: (f['cliente'] ?? {}) as { tipoDoc: string; numero: string; nombre: string; direccion?: string },
    items: (f['items'] ?? []) as ItemCpe[],
    totalGravada: num(f['total_gravada']),
    totalExonerada: num(f['total_exonerada']),
    totalInafecta: num(f['total_inafecta']),
    igv: num(f['igv']),
    total: num(f['total']),
    formaPago: (txt(f['forma_pago']) || 'contado') as 'contado' | 'credito',
    cuotas: (f['cuotas'] ?? []) as { monto: number; fecha: string }[],
    detraccion: (f['detraccion'] ?? {}) as { codigo?: string; porcentaje?: number; monto?: number; cuenta?: string },
    referenciaId: txt(f['referencia_id']) || null,
    motivoCodigo: txt(f['motivo_codigo']),
    motivoTexto: txt(f['motivo_texto']),
    observaciones: txt(f['observaciones']),
    cuentaContable: txt(f['cuenta_contable']),
    estado: txt(f['estado']),
    hash: txt(f['hash']),
    sunatCodigo: txt(f['sunat_codigo']),
    sunatMensaje: txt(f['sunat_mensaje']),
    enviadoEn: txt(f['enviado_en']) || null,
    ventaId: txt(f['venta_id']) || null,
    ventaError: txt(f['venta_error']),
    bajaMotivo: txt(f['baja_motivo']),
    creadoNombre: txt(f['creado_nombre']),
    creadoEn: txt(f['creado_en']),
  };
}
type Cpe = ReturnType<typeof aCpe>;

function aBaja(f: Fila) {
  return {
    id: txt(f['id']),
    tipo: txt(f['tipo']) as 'RA' | 'RC',
    fecha: txt(f['fecha']),
    correlativo: Number(f['correlativo']),
    motivo: txt(f['motivo']),
    estado: txt(f['estado']),
    ticket: txt(f['ticket']),
    sunatCodigo: txt(f['sunat_codigo']),
    sunatMensaje: txt(f['sunat_mensaje']),
    creadoNombre: txt(f['creado_nombre']),
    creadoEn: txt(f['creado_en']),
  };
}

/** Fecha y hora de Lima (UTC-5). */
function ahoraLima(d = new Date()) {
  const lima = new Date(d.getTime() - 5 * 3600_000).toISOString();
  return { fecha: lima.slice(0, 10), hora: lima.slice(11, 19) };
}

const mensajeCdr = (cdr: { descripcion: string; observaciones: string[] }) =>
  [cdr.descripcion, ...cdr.observaciones.map((o) => `Observación: ${o}`)].filter(Boolean).join('\n');

// Evita enviar dos veces el mismo comprobante si se pulsa "Emitir" repetido (una instancia de la API)
const enviando = new Set<string>();

@Injectable()
export class CpeService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private db(u: UsuarioActual) {
    return this.supabase.paraUsuario(u.token);
  }
  private async rpc(u: UsuarioActual, fn: string, args: Fila) {
    return datosOError(await this.db(u).rpc(fn, args));
  }

  /** Datos del emisor y credenciales descifradas (solo en memoria). */
  private async contexto(u: UsuarioActual, e: EmpresaActual) {
    const k = this.config.get('SUNAT_CLAVE_CIFRADO', { infer: true });
    if (!k) throw new ServiceUnavailableException('El servidor aún no tiene configurada la clave de cifrado para SUNAT (SUNAT_CLAVE_CIFRADO).');
    const c = (await this.rpc(u, 'cpe_credenciales', { p_empresa: e.id })) as { usuarioSol: string; secreto: string };
    const r = await this.db(u).from('empresas').select('ruc, razon_social, nombre_comercial, direccion').eq('id', e.id).single();
    const emp = datosOError(r) as Fila;
    const ruc = txt(emp['ruc']);
    if (!/^\d{11}$/.test(ruc)) throw new UnprocessableEntityException('Registra primero el RUC de la empresa (Configuración → Datos de la empresa).');
    let secreto: { claveSol: string; pfx: string; pfxClave: string };
    try {
      secreto = JSON.parse(descifrar(c.secreto, k, e.id)) as typeof secreto;
    } catch {
      throw new UnprocessableEntityException('No se pudieron leer las credenciales guardadas. Vuelve a ingresarlas en Configuración → Conexión con SUNAT.');
    }
    let cert;
    try {
      cert = leerPfx(secreto.pfx, secreto.pfxClave);
    } catch (err) {
      throw new UnprocessableEntityException((err as Error).message);
    }
    if (cert.vence < ahoraLima().fecha) throw new UnprocessableEntityException('El certificado digital está vencido. Sube uno vigente en Configuración → Conexión con SUNAT.');
    const cred: CredencialesCpe = { ruc, usuarioSol: c.usuarioSol, claveSol: secreto.claveSol };
    const emisor = { ruc, razonSocial: txt(emp['razon_social']), nombreComercial: txt(emp['nombre_comercial']), direccion: txt(emp['direccion']) };
    return { cred, cert, emisor };
  }

  // ─── Consultas ───
  async listar(u: UsuarioActual, e: EmpresaActual) {
    const r = await this.db(u).from('cpe_comprobantes').select(COLUMNAS).eq('empresa_id', e.id).order('creado_en', { ascending: false }).limit(500);
    return ((datosOError(r) as unknown as Fila[] | null) ?? []).map(aCpe);
  }

  private async fila(u: UsuarioActual, e: EmpresaActual, id: string): Promise<Cpe> {
    const r = await this.db(u).from('cpe_comprobantes').select(COLUMNAS).eq('empresa_id', e.id).eq('id', id).maybeSingle();
    const f = datosOError(r) as unknown as Fila | null;
    if (!f) throw new UnprocessableEntityException('Comprobante no encontrado');
    return aCpe(f);
  }

  async ver(u: UsuarioActual, e: EmpresaActual, id: string) {
    const cpe = await this.fila(u, e, id);
    const r = await this.db(u)
      .from('cpe_bajas')
      .select('id, tipo, fecha, correlativo, motivo, estado, ticket, sunat_codigo, sunat_mensaje, creado_nombre, creado_en')
      .eq('empresa_id', e.id)
      .eq('comprobante_id', id)
      .order('creado_en', { ascending: false });
    return { ...cpe, bajas: ((datosOError(r) as unknown as Fila[] | null) ?? []).map(aBaja) };
  }

  async archivo(u: UsuarioActual, e: EmpresaActual, id: string, tipo: 'xml' | 'cdr') {
    const r = await this.db(u).from('cpe_comprobantes').select('tipo, serie, numero, xml_firmado, cdr').eq('empresa_id', e.id).eq('id', id).maybeSingle();
    const f = datosOError(r) as unknown as Fila | null;
    if (!f) throw new UnprocessableEntityException('Comprobante no encontrado');
    const contenido = txt(tipo === 'xml' ? f['xml_firmado'] : f['cdr']);
    if (!contenido) throw new UnprocessableEntityException(tipo === 'xml' ? 'El comprobante aún no se ha emitido' : 'SUNAT aún no entrega la constancia');
    return { nombre: `${txt(f['tipo'])}-${txt(f['serie'])}-${txt(f['numero'])}`, contenido };
  }

  // ─── Borradores ───
  guardar(u: UsuarioActual, e: EmpresaActual, id: string | null, dto: CpeDto) {
    return this.rpc(u, 'cpe_guardar', { p_empresa: e.id, p_id: id, p_datos: dto });
  }

  async eliminar(u: UsuarioActual, e: EmpresaActual, id: string) {
    await this.rpc(u, 'cpe_eliminar', { p_empresa: e.id, p_id: id });
  }

  async registrarVenta(u: UsuarioActual, e: EmpresaActual, id: string) {
    await this.rpc(u, 'cpe_registrar_venta', { p_empresa: e.id, p_id: id });
    return this.ver(u, e, id);
  }

  private async datosXml(u: UsuarioActual, e: EmpresaActual, c: Cpe, emisor: CpeParaXml['emisor']): Promise<CpeParaXml> {
    let referencia: CpeParaXml['referencia'] = null;
    if (c.referenciaId) {
      const ref = await this.fila(u, e, c.referenciaId);
      referencia = { tipo: ref.tipo, serie: ref.serie, numero: Number(ref.numero) };
    }
    const det = c.detraccion;
    return {
      emisor,
      tipo: c.tipo,
      serie: c.serie,
      numero: Number(c.numero),
      fechaEmision: String(c.fechaEmision),
      horaEmision: c.horaEmision,
      fechaVencimiento: c.fechaVencimiento,
      moneda: c.moneda,
      cliente: c.cliente,
      // Los importes vienen calculados por la base; se recalculan igual para el XML
      items: c.items.map((i) => calcularItem({ ...i, cantidad: Number(i.cantidad), valorUnitario: Number(i.valorUnitario) })),
      totalGravada: c.totalGravada,
      totalExonerada: c.totalExonerada,
      totalInafecta: c.totalInafecta,
      igv: c.igv,
      total: c.total,
      formaPago: c.formaPago,
      cuotas: c.cuotas.map((q) => ({ monto: Number(q.monto), fecha: q.fecha })),
      detraccion: det?.codigo ? { codigo: det.codigo, porcentaje: Number(det.porcentaje), monto: Number(det.monto), cuenta: String(det.cuenta) } : null,
      referencia,
      motivoCodigo: c.motivoCodigo,
      motivoTexto: c.motivoTexto,
      observaciones: c.observaciones,
    };
  }

  // ─── Emisión ───
  /** Numera, firma y envía a SUNAT; la respuesta (CDR) llega en el acto. */
  async emitir(u: UsuarioActual, e: EmpresaActual, id: string) {
    if (enviando.has(id)) throw new ConflictException('Este comprobante ya se está enviando');
    enviando.add(id);
    try {
      const antes = await this.fila(u, e, id);
      if (!['borrador', 'rechazada', 'error'].includes(antes.estado)) throw new ConflictException('El comprobante ya fue emitido');
      const { cred, cert, emisor } = await this.contexto(u, e);

      await this.rpc(u, 'cpe_preparar_envio', { p_empresa: e.id, p_id: id, p_hora: ahoraLima().hora });
      const c = await this.fila(u, e, id);
      const datos = await this.datosXml(u, e, c, emisor);
      const { xml, hash } = firmarXml(construirXmlCpe(datos), cert.clavePem, cert.certPem);
      const nombre = `${cred.ruc}-${c.tipo}-${c.serie}-${c.numero}`;

      let respuesta: Fila;
      try {
        const zip = await enviarComprobante(cred, nombre, xml);
        const cdr = await leerCdr(zip);
        const n = Number(cdr.codigo);
        const estado = n === 0 ? 'aceptada' : n >= 4000 ? 'observada' : 'rechazada';
        respuesta = { estado, codigo: cdr.codigo, mensaje: mensajeCdr(cdr), cdr: zip, xml, hash };
      } catch (err) {
        const rechazo = err instanceof FallaSunat && err.rechazo;
        respuesta = {
          estado: rechazo ? 'rechazada' : 'error',
          codigo: err instanceof ErrorSunat ? err.codigo.slice(0, 10) : '',
          mensaje: err instanceof Error ? err.message : 'No se pudo enviar a SUNAT',
          xml,
          hash,
        };
      }
      await this.rpc(u, 'cpe_registrar_respuesta', { p_empresa: e.id, p_id: id, p_datos: respuesta });
      return this.ver(u, e, id);
    } finally {
      enviando.delete(id);
    }
  }

  // ─── Bajas ───
  async darDeBaja(u: UsuarioActual, e: EmpresaActual, id: string, motivo: string) {
    const ctx = await this.contexto(u, e);
    const b = (await this.rpc(u, 'cpe_preparar_baja', { p_empresa: e.id, p_id: id, p_motivo: motivo })) as {
      id: string;
      tipo: 'RA' | 'RC';
      fecha: string;
      correlativo: number;
    };
    const c = await this.fila(u, e, id);
    let referencia: BajaParaXml['comprobante']['referencia'] = null;
    if (c.referenciaId) {
      const ref = await this.fila(u, e, c.referenciaId);
      referencia = { tipo: ref.tipo, serie: ref.serie, numero: Number(ref.numero) };
    }
    const datos: BajaParaXml = {
      emisor: { ruc: ctx.emisor.ruc, razonSocial: ctx.emisor.razonSocial },
      tipo: b.tipo,
      fecha: b.fecha,
      correlativo: b.correlativo,
      fechaReferencia: String(c.fechaEmision),
      motivo,
      comprobante: {
        tipo: c.tipo,
        serie: c.serie,
        numero: Number(c.numero),
        moneda: c.moneda,
        cliente: { tipoDoc: c.cliente.tipoDoc, numero: c.cliente.numero },
        totalGravada: c.totalGravada,
        totalExonerada: c.totalExonerada,
        totalInafecta: c.totalInafecta,
        igv: c.igv,
        total: c.total,
        referencia,
      },
    };
    const { xml } = firmarXml(construirXmlBaja(datos), ctx.cert.clavePem, ctx.cert.certPem);
    let ticket: string;
    try {
      ticket = await enviarResumen(ctx.cred, `${ctx.cred.ruc}-${idBaja(datos)}`, xml);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo enviar la baja a SUNAT';
      await this.rpc(u, 'cpe_registrar_baja', {
        p_empresa: e.id,
        p_baja: b.id,
        p_datos: { estado: err instanceof FallaSunat && err.rechazo ? 'rechazada' : 'error', codigo: err instanceof ErrorSunat ? err.codigo.slice(0, 10) : '', mensaje: msg, xml },
      });
      throw new UnprocessableEntityException(msg);
    }
    await this.rpc(u, 'cpe_registrar_baja', { p_empresa: e.id, p_baja: b.id, p_datos: { estado: 'pendiente', ticket, xml } });

    // SUNAT procesa en segundos: se consulta unas veces antes de responder
    for (const espera of [2000, 3000, 5000]) {
      await new Promise((r) => setTimeout(r, espera));
      const listo = await this.revisarBaja(u, e, b.id, ctx.cred, ticket).catch(() => false);
      if (listo) break;
    }
    return this.ver(u, e, id);
  }

  /** Vuelve a consultar el ticket de una baja pendiente. */
  async consultarBaja(u: UsuarioActual, e: EmpresaActual, id: string) {
    const r = await this.db(u).from('cpe_bajas').select('id, ticket').eq('empresa_id', e.id).eq('comprobante_id', id).eq('estado', 'pendiente').maybeSingle();
    const b = datosOError(r) as unknown as Fila | null;
    if (!b) throw new ConflictException('No hay una baja pendiente de respuesta');
    const { cred } = await this.contexto(u, e);
    try {
      await this.revisarBaja(u, e, txt(b['id']), cred, txt(b['ticket']));
    } catch (err) {
      throw new UnprocessableEntityException(err instanceof Error ? err.message : 'No se pudo consultar a SUNAT');
    }
    return this.ver(u, e, id);
  }

  /** Consulta el ticket y guarda el resultado. Devuelve true si SUNAT ya respondió. */
  private async revisarBaja(u: UsuarioActual, e: EmpresaActual, bajaId: string, cred: CredencialesCpe, ticket: string): Promise<boolean> {
    const t = await consultarResumen(cred, ticket);
    if (t.codigo === '98') return false;
    let datos: Fila;
    if (t.cdrZipBase64) {
      const cdr = await leerCdr(t.cdrZipBase64);
      datos = { estado: cdr.aceptada && t.codigo === '0' ? 'aceptada' : 'rechazada', codigo: cdr.codigo, mensaje: mensajeCdr(cdr), cdr: t.cdrZipBase64 };
    } else if (t.codigo === '0') {
      return false;
    } else {
      datos = { estado: 'rechazada', codigo: t.codigo, mensaje: 'SUNAT rechazó la baja' };
    }
    await this.rpc(u, 'cpe_registrar_baja', { p_empresa: e.id, p_baja: bajaId, p_datos: datos });
    return true;
  }

  // ─── Prueba en el ambiente beta ───
  /**
   * Envía una factura de prueba al ambiente BETA de SUNAT (sin valor legal), firmada con el certificado
   * de la empresa: confirma que el certificado y el formato funcionan antes de emitir de verdad.
   */
  async probarBeta(u: UsuarioActual, e: EmpresaActual) {
    const { cert, emisor } = await this.contexto(u, e);
    const { fecha, hora } = ahoraLima();
    const item = calcularItem({ descripcion: 'Servicio de prueba', unidad: 'ZZ', cantidad: 1, valorUnitario: 100, afectacion: '10' });
    const datos: CpeParaXml = {
      emisor,
      tipo: '01',
      serie: 'F001',
      numero: Math.floor(Date.now() / 1000) % 9_000_000,
      fechaEmision: fecha,
      horaEmision: hora,
      moneda: 'PEN',
      cliente: { tipoDoc: '6', numero: '20131312955', nombre: 'SUPERINTENDENCIA NACIONAL DE ADUANAS Y DE ADMINISTRACION TRIBUTARIA' },
      items: [item],
      totalGravada: 100,
      totalExonerada: 0,
      totalInafecta: 0,
      igv: 18,
      total: 118,
      formaPago: 'contado',
      cuotas: [],
    };
    const { xml } = firmarXml(construirXmlCpe(datos), cert.clavePem, cert.certPem);
    try {
      const cdr = await leerCdr(await enviarComprobante(credencialesBeta(emisor.ruc), `${emisor.ruc}-01-F001-${datos.numero}`, xml));
      return { ok: cdr.aceptada, mensaje: cdr.aceptada ? 'El ambiente de pruebas de SUNAT aceptó la factura de prueba: el certificado y el formato están bien.' : `SUNAT (pruebas): ${cdr.codigo} ${mensajeCdr(cdr)}` };
    } catch (err) {
      return { ok: false, mensaje: err instanceof Error ? `SUNAT (pruebas): ${err.message}` : 'No se pudo probar' };
    }
  }
}

// ─── Controlador ───────────────────────────────────────────────────
/** Comprobantes de pago electrónicos. Los permisos los exige la base de datos (Ventas y Contabilidad). */
@ApiTags('Comprobantes electrónicos')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Empresa-Id', required: true, description: 'UUID de la empresa' })
@RequiereEmpresa()
@Controller({ path: 'comprobantes', version: '1' })
export class CpeController {
  constructor(private readonly s: CpeService) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.listar(u, e);
  }

  @Post('probar-beta')
  @HttpCode(200)
  @RequiereEmpresa(Rol.Dueno, Rol.Admin)
  probarBeta(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.probarBeta(u, e);
  }

  @Get(':id')
  ver(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.ver(u, e, id);
  }

  @Get(':id/xml')
  xml(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.archivo(u, e, id, 'xml');
  }

  @Get(':id/cdr')
  cdr(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.archivo(u, e, id, 'cdr');
  }

  @Post()
  crear(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: CpeDto) {
    return this.s.guardar(u, e, null, dto);
  }

  @Put(':id')
  editar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CpeDto) {
    return this.s.guardar(u, e, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  eliminar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.eliminar(u, e, id);
  }

  @Post(':id/emitir')
  @HttpCode(200)
  emitir(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.emitir(u, e, id);
  }

  @Post(':id/registrar-venta')
  @HttpCode(200)
  registrarVenta(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.registrarVenta(u, e, id);
  }

  @Post(':id/baja')
  @HttpCode(200)
  baja(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BajaDto) {
    return this.s.darDeBaja(u, e, id, dto.motivo);
  }

  @Post(':id/consultar-baja')
  @HttpCode(200)
  consultarBaja(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.consultarBaja(u, e, id);
  }
}
