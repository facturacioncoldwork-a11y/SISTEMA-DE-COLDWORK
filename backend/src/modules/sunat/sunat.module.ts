import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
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
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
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
import { cifrar, descifrar } from './cifrado.js';
import { CpeController, CpeService } from './cpe.js';
import { probarCredencialesCpe } from './cpe-soap.js';
import { firmarXml } from './firma.js';
import { consultarTicket, enviarGuia, ErrorSunat, obtenerToken, olvidarToken, type CredencialesGre } from './gre-api.js';
import { construirXmlGuia, type GuiaParaXml } from './gre-xml.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const mayus = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
type Fila = Record<string, unknown>;

// ─── DTOs: conexión ────────────────────────────────────────────────
export class ConexionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^[A-Za-z0-9-]{8,64}$/, { message: 'Revisa el client_id' }) @Transform(recortar) clientId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(8) @MaxLength(200) @Transform(recortar) clientSecret?: string;
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9]{3,12}$/, { message: 'El usuario SOL tiene de 3 a 12 letras o números' }) @Transform(mayus) usuarioSol!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(4) @MaxLength(60) claveSol?: string;
  @ApiPropertyOptional({ description: 'Certificado .pfx/.p12 en base64' }) @IsOptional() @IsString() @MaxLength(400_000) certificado?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) certificadoClave?: string;
  @ApiProperty() @IsString() @Matches(/^T[A-Z0-9]{3}$/, { message: 'La serie empieza con T (ej. T001)' }) @Transform(mayus) serie!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^F[A-Z0-9]{3}$/, { message: 'La serie de facturas empieza con F (ej. F001)' }) @Transform(mayus) serieFactura?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(/^B[A-Z0-9]{3}$/, { message: 'La serie de boletas empieza con B (ej. B001)' }) @Transform(mayus) serieBoleta?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^(\d{6})?$/, { message: 'El ubigeo tiene 6 dígitos' }) partidaUbigeo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) @Transform(recortar) partidaDireccion?: string;
}

// ─── DTOs: guía ────────────────────────────────────────────────────
class DocumentoDto {
  @ApiProperty({ enum: ['6', '1', '4', '7', '0'] }) @IsIn(['6', '1', '4', '7', '0']) tipoDoc!: string;
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9-]{1,15}$/) @Transform(mayus) numero!: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(200) @Transform(recortar) nombre!: string;
}
class DireccionDto {
  @ApiProperty() @Matches(/^\d{6}$/, { message: 'El ubigeo tiene 6 dígitos' }) ubigeo!: string;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(200) @Transform(recortar) direccion!: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^(\d{4})?$/) establecimiento?: string;
}
class TransportistaDto {
  @ApiProperty() @Matches(/^(10|15|17|20)\d{9}$/) ruc!: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(200) @Transform(recortar) nombre!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) @Transform(mayus) mtc?: string;
}
class VehiculoDto {
  @ApiProperty() @IsString() @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '').toUpperCase() : value)) @Matches(/^[A-Z0-9]{5,8}$/) placa!: string;
}
class ConductorDto {
  @ApiProperty() @IsIn(['1', '4', '7']) tipoDoc!: string;
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9]{5,12}$/) numero!: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(100) @Transform(recortar) nombres!: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(100) @Transform(recortar) apellidos!: string;
  @ApiProperty() @IsString() @Transform(mayus) @Matches(/^[A-Z0-9]{9,10}$/, { message: 'La licencia tiene 9 o 10 caracteres' }) licencia!: string;
}
class ItemDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(250) @Transform(recortar) descripcion!: string;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(99_999_999) cantidad!: number;
  @ApiProperty() @IsString() @Matches(/^[A-Z0-9]{2,3}$/) unidad!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) @Transform(recortar) codigo?: string;
}
class DocumentoRelDto {
  @ApiProperty() @Matches(/^\d{2}$/) tipo!: string;
  @ApiProperty() @IsString() @Transform(mayus) @Matches(/^[A-Z0-9]{1,4}-\d{1,8}$/, { message: 'El documento relacionado va como SERIE-NÚMERO' }) numero!: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^((10|15|17|20)\d{9})?$/) emisorRuc?: string;
}

export class GuiaDto {
  @ApiProperty() @IsString() @Transform(mayus) @Matches(/^T[A-Z0-9]{3}$/) serie!: string;
  @ApiProperty() @Matches(FECHA) fechaTraslado!: string;
  @ApiProperty() @IsIn(['01', '02', '03', '04', '05', '06', '07', '13', '14', '17']) motivo!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) @Transform(recortar) motivoDetalle?: string;
  @ApiProperty({ enum: ['01', '02'] }) @IsIn(['01', '02']) modalidad!: '01' | '02';
  @ApiPropertyOptional() @IsOptional() @IsBoolean() vehiculoM1l?: boolean;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(9_999_999) peso!: number;
  @ApiProperty({ enum: ['KGM', 'TNE'] }) @IsIn(['KGM', 'TNE']) unidadPeso!: 'KGM' | 'TNE';
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(999_999) bultos?: number;
  @ApiProperty({ type: DocumentoDto }) @IsObject() @ValidateNested() @Type(() => DocumentoDto) destinatario!: DocumentoDto;
  @ApiProperty({ type: DireccionDto }) @IsObject() @ValidateNested() @Type(() => DireccionDto) partida!: DireccionDto;
  @ApiProperty({ type: DireccionDto }) @IsObject() @ValidateNested() @Type(() => DireccionDto) llegada!: DireccionDto;
  @ApiPropertyOptional({ type: TransportistaDto }) @IsOptional() @IsObject() @ValidateNested() @Type(() => TransportistaDto) transportista?: TransportistaDto;
  @ApiPropertyOptional({ type: VehiculoDto }) @IsOptional() @IsObject() @ValidateNested() @Type(() => VehiculoDto) vehiculo?: VehiculoDto;
  @ApiPropertyOptional({ type: ConductorDto }) @IsOptional() @IsObject() @ValidateNested() @Type(() => ConductorDto) conductor?: ConductorDto;
  @ApiProperty({ type: [ItemDto] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => ItemDto) items!: ItemDto[];
  @ApiPropertyOptional({ type: DocumentoRelDto }) @IsOptional() @IsObject() @ValidateNested() @Type(() => DocumentoRelDto) documentoRel?: DocumentoRelDto;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) @Transform(recortar) observaciones?: string;
}

export class AnularDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(200) @Transform(recortar) motivo!: string;
}

// ─── Conversión ───────────────────────────────────────────────────
const COLUMNAS_LISTA =
  'id, serie, numero, fecha_emision, fecha_traslado, motivo, motivo_detalle, modalidad, vehiculo_m1l, peso, unidad_peso, bultos, ' +
  'destinatario, partida, llegada, transportista, vehiculo, conductor, items, documento_rel, observaciones, estado, ticket, hash, ' +
  'sunat_codigo, sunat_mensaje, sunat_enlace, enviado_en, motivo_anulacion, creado_nombre, creado_en';

const txt = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

export function aGuia(f: Fila) {
  return {
    id: txt(f['id']),
    serie: txt(f['serie']),
    numero: Number(f['numero']),
    fechaEmision: txt(f['fecha_emision']) || null,
    fechaTraslado: txt(f['fecha_traslado']),
    motivo: txt(f['motivo']),
    motivoDetalle: txt(f['motivo_detalle']),
    modalidad: txt(f['modalidad']),
    vehiculoM1l: !!f['vehiculo_m1l'],
    peso: Number(f['peso']),
    unidadPeso: txt(f['unidad_peso']),
    bultos: f['bultos'] == null ? null : Number(f['bultos']),
    destinatario: f['destinatario'] ?? {},
    partida: f['partida'] ?? {},
    llegada: f['llegada'] ?? {},
    transportista: f['transportista'] ?? {},
    vehiculo: f['vehiculo'] ?? {},
    conductor: f['conductor'] ?? {},
    items: f['items'] ?? [],
    documentoRel: f['documento_rel'] ?? {},
    observaciones: txt(f['observaciones']),
    estado: txt(f['estado']),
    ticket: txt(f['ticket']),
    hash: txt(f['hash']),
    sunatCodigo: txt(f['sunat_codigo']),
    sunatMensaje: txt(f['sunat_mensaje']),
    sunatEnlace: txt(f['sunat_enlace']),
    enviadoEn: txt(f['enviado_en']) || null,
    motivoAnulacion: txt(f['motivo_anulacion']),
    creadoNombre: txt(f['creado_nombre']),
    creadoEn: txt(f['creado_en']),
  };
}

interface Secreto {
  clientSecret: string;
  claveSol: string;
  pfx: string;
  pfxClave: string;
}

/** Fecha y hora de Lima (UTC-5, sin horario de verano). */
export function ahoraLima(d = new Date()) {
  const lima = new Date(d.getTime() - 5 * 3600_000).toISOString();
  return { fecha: lima.slice(0, 10), hora: lima.slice(11, 19) };
}

// Evita enviar dos veces la misma guía si se pulsa "Emitir" repetido (una instancia de la API)
const enviando = new Set<string>();

@Injectable()
export class SunatService {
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
  private claveServidor(): string {
    const k = this.config.get('SUNAT_CLAVE_CIFRADO', { infer: true });
    if (!k) throw new ServiceUnavailableException('El servidor aún no tiene configurada la clave de cifrado para SUNAT (SUNAT_CLAVE_CIFRADO).');
    return k;
  }
  private async empresaDatos(u: UsuarioActual, e: EmpresaActual) {
    const r = await this.db(u).from('empresas').select('ruc, razon_social').eq('id', e.id).single();
    const f = datosOError(r) as Fila;
    const ruc = txt(f['ruc']);
    if (!/^\d{11}$/.test(ruc)) throw new UnprocessableEntityException('Registra primero el RUC de la empresa (Configuración → Datos de la empresa).');
    return { ruc, razonSocial: txt(f['razon_social']) };
  }

  /** Credenciales descifradas de la empresa (solo en memoria, nunca se devuelven al navegador). */
  private async credenciales(u: UsuarioActual, e: EmpresaActual, paraGuias = true): Promise<{ cred: CredencialesGre; secreto: Secreto; razonSocial: string }> {
    const c = (await this.rpc(u, 'sunat_credenciales', { p_empresa: e.id })) as { clientId: string; usuarioSol: string; secreto: string };
    if (paraGuias && !c.clientId) {
      throw new UnprocessableEntityException('Para emitir guías registra el client_id y el client_secret de SUNAT en Configuración → Conexión con SUNAT.');
    }
    const { ruc, razonSocial } = await this.empresaDatos(u, e);
    let secreto: Secreto;
    try {
      secreto = JSON.parse(descifrar(c.secreto, this.claveServidor(), e.id)) as Secreto;
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      throw new UnprocessableEntityException('No se pudieron leer las credenciales guardadas. Vuelve a ingresarlas en Configuración → Conexión con SUNAT.');
    }
    return { cred: { ruc, clientId: c.clientId, clientSecret: secreto.clientSecret, usuarioSol: c.usuarioSol, claveSol: secreto.claveSol }, secreto, razonSocial };
  }

  // ─── Conexión ───
  estado(u: UsuarioActual, e: EmpresaActual) {
    return this.rpc(u, 'sunat_estado', { p_empresa: e.id });
  }

  async guardarConexion(u: UsuarioActual, e: EmpresaActual, dto: ConexionDto) {
    const clave = this.claveServidor();
    // Lo que no se vuelve a escribir se conserva (los secretos nunca se muestran)
    let anterior: Secreto | null = null;
    let clientIdAnterior = '';
    const necesitaAnterior = !dto.clientId || !dto.clientSecret || !dto.claveSol || !dto.certificado;
    if (necesitaAnterior) {
      try {
        const c = await this.credenciales(u, e, false);
        anterior = c.secreto;
        clientIdAnterior = c.cred.clientId;
      } catch {
        anterior = null;
      }
    }
    // client_id y client_secret solo los usan las guías de remisión; las facturas usan el usuario SOL
    const clientId = dto.clientId || clientIdAnterior;
    const secreto: Secreto = {
      clientSecret: clientId ? dto.clientSecret || anterior?.clientSecret || '' : '',
      claveSol: dto.claveSol || anterior?.claveSol || '',
      pfx: dto.certificado || anterior?.pfx || '',
      pfxClave: dto.certificado ? (dto.certificadoClave ?? '') : (anterior?.pfxClave ?? ''),
    };
    if (!secreto.claveSol || !secreto.pfx) {
      throw new BadRequestException('Completa la clave SOL y el certificado digital.');
    }
    if (clientId && !secreto.clientSecret) {
      throw new BadRequestException('Escribe el client_secret que acompaña al client_id (se usan para las guías de remisión).');
    }
    let cert;
    try {
      cert = leerPfx(secreto.pfx, secreto.pfxClave);
    } catch (err) {
      throw new UnprocessableEntityException((err as Error).message);
    }
    if (cert.vence < ahoraLima().fecha) throw new UnprocessableEntityException(`El certificado digital venció el ${cert.vence.split('-').reverse().join('/')}.`);

    await this.rpc(u, 'sunat_guardar_conexion', {
      p_empresa: e.id,
      p_datos: {
        clientId,
        usuarioSol: dto.usuarioSol,
        secreto: cifrar(JSON.stringify(secreto), clave, e.id),
        certTitular: cert.titular,
        certRuc: cert.ruc,
        certVence: cert.vence,
        serie: dto.serie,
        serieFactura: dto.serieFactura ?? 'F001',
        serieBoleta: dto.serieBoleta ?? 'B001',
        partidaUbigeo: dto.partidaUbigeo ?? '',
        partidaDireccion: dto.partidaDireccion ?? '',
      },
    });
    return this.estado(u, e);
  }

  async quitarConexion(u: UsuarioActual, e: EmpresaActual) {
    await this.rpc(u, 'sunat_quitar_conexion', { p_empresa: e.id });
  }

  /**
   * Confirma las credenciales sin emitir nada: usuario y clave SOL contra el servicio de comprobantes
   * y, si hay client_id, pide un token de la API de guías.
   */
  async probar(u: UsuarioActual, e: EmpresaActual) {
    const { cred, secreto } = await this.credenciales(u, e, false);
    let ok = true;
    let mensaje = cred.clientId ? 'SUNAT aceptó las credenciales para comprobantes y guías.' : 'SUNAT aceptó el usuario y la clave SOL para comprobantes.';
    try {
      const cert = leerPfx(secreto.pfx, secreto.pfxClave);
      if (cert.ruc && cert.ruc !== cred.ruc) throw new ErrorSunat(`El certificado es del RUC ${cert.ruc}, no de ${cred.ruc}.`);
      await probarCredencialesCpe({ ruc: cred.ruc, usuarioSol: cred.usuarioSol, claveSol: cred.claveSol });
      if (cred.clientId) {
        olvidarToken(cred);
        await obtenerToken(cred, true);
      }
    } catch (err) {
      ok = false;
      mensaje = err instanceof Error ? err.message : 'No se pudo probar la conexión';
    }
    await this.rpc(u, 'sunat_registrar_prueba', { p_empresa: e.id, p_ok: ok, p_mensaje: mensaje.slice(0, 300) });
    return { ok, mensaje };
  }

  // ─── Guías ───
  async listar(u: UsuarioActual, e: EmpresaActual) {
    const r = await this.db(u).from('gre_guias').select(COLUMNAS_LISTA).eq('empresa_id', e.id).order('creado_en', { ascending: false }).limit(500);
    return ((datosOError(r) as unknown as Fila[] | null) ?? []).map(aGuia);
  }

  private async fila(u: UsuarioActual, e: EmpresaActual, id: string, columnas = COLUMNAS_LISTA) {
    const r = await this.db(u).from('gre_guias').select(columnas).eq('empresa_id', e.id).eq('id', id).maybeSingle();
    const f = datosOError(r) as unknown as Fila | null;
    if (!f) throw new UnprocessableEntityException('Guía no encontrada');
    return f;
  }

  async ver(u: UsuarioActual, e: EmpresaActual, id: string) {
    return aGuia(await this.fila(u, e, id));
  }

  guardar(u: UsuarioActual, e: EmpresaActual, id: string | null, dto: GuiaDto) {
    return this.rpc(u, 'gre_guardar', { p_empresa: e.id, p_id: id, p_datos: dto });
  }

  async eliminar(u: UsuarioActual, e: EmpresaActual, id: string) {
    await this.rpc(u, 'gre_eliminar_borrador', { p_empresa: e.id, p_id: id });
  }

  async anular(u: UsuarioActual, e: EmpresaActual, id: string, motivo: string) {
    await this.rpc(u, 'gre_anular', { p_empresa: e.id, p_id: id, p_motivo: motivo });
  }

  async archivo(u: UsuarioActual, e: EmpresaActual, id: string, tipo: 'xml' | 'cdr') {
    const f = await this.fila(u, e, id, 'serie, numero, xml_firmado, cdr');
    const contenido = txt(tipo === 'xml' ? f['xml_firmado'] : f['cdr']);
    if (!contenido) throw new UnprocessableEntityException(tipo === 'xml' ? 'La guía aún no se ha enviado' : 'SUNAT aún no entrega la constancia');
    return { nombre: `${txt(f['serie'])}-${txt(f['numero'])}`, contenido };
  }

  /** Firma, envía a SUNAT y espera unos segundos la respuesta. */
  async emitir(u: UsuarioActual, e: EmpresaActual, id: string) {
    if (enviando.has(id)) throw new ConflictException('Esta guía ya se está enviando');
    enviando.add(id);
    try {
      const g = aGuia(await this.fila(u, e, id));
      if (g.estado !== 'borrador' && g.estado !== 'rechazada') throw new ConflictException('La guía ya fue enviada');
      const { cred, secreto, razonSocial } = await this.credenciales(u, e);

      let cert;
      try {
        cert = leerPfx(secreto.pfx, secreto.pfxClave);
      } catch (err) {
        throw new UnprocessableEntityException((err as Error).message);
      }
      const { fecha, hora } = ahoraLima();
      if (cert.vence < fecha) throw new UnprocessableEntityException('El certificado digital está vencido. Sube uno vigente en Configuración → Conexión con SUNAT.');
      if (String(g.fechaTraslado) < fecha) throw new UnprocessableEntityException('La fecha de traslado ya pasó: corrígela antes de emitir.');

      const datos: GuiaParaXml = {
        emisor: { ruc: cred.ruc, razonSocial },
        serie: String(g.serie),
        numero: g.numero,
        fechaEmision: fecha,
        horaEmision: hora,
        fechaTraslado: String(g.fechaTraslado),
        motivo: String(g.motivo),
        motivoDetalle: String(g.motivoDetalle),
        modalidad: g.modalidad as '01' | '02',
        vehiculoM1l: g.vehiculoM1l,
        peso: g.peso,
        unidadPeso: g.unidadPeso as 'KGM' | 'TNE',
        bultos: g.bultos,
        destinatario: g.destinatario as GuiaParaXml['destinatario'],
        partida: g.partida as GuiaParaXml['partida'],
        llegada: g.llegada as GuiaParaXml['llegada'],
        transportista: g.transportista as GuiaParaXml['transportista'],
        vehiculo: g.vehiculo as GuiaParaXml['vehiculo'],
        conductor: g.conductor as GuiaParaXml['conductor'],
        items: g.items as GuiaParaXml['items'],
        documentoRel: g.documentoRel as GuiaParaXml['documentoRel'],
        observaciones: String(g.observaciones),
      };
      const { xml, hash } = firmarXml(construirXmlGuia(datos), cert.clavePem, cert.certPem);
      const nombre = `${cred.ruc}-09-${datos.serie}-${datos.numero}`;

      let ticket: string;
      try {
        ticket = (await enviarGuia(cred, nombre, xml)).ticket;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo enviar a SUNAT';
        await this.rpc(u, 'gre_registrar_respuesta', {
          p_empresa: e.id,
          p_id: id,
          p_datos: { estado: 'error', codigo: err instanceof ErrorSunat ? err.codigo.slice(0, 10) : '', mensaje: msg },
        });
        throw new UnprocessableEntityException(msg);
      }
      await this.rpc(u, 'gre_registrar_envio', { p_empresa: e.id, p_id: id, p_datos: { ticket, hash, xml, fechaEmision: fecha } });

      // SUNAT procesa en segundos: se consulta unas veces antes de responder
      for (const espera of [1500, 2500, 4000]) {
        await new Promise((r) => setTimeout(r, espera));
        const listo = await this.revisarTicket(u, e, id, cred, ticket).catch(() => false);
        if (listo) break;
      }
      return this.ver(u, e, id);
    } finally {
      enviando.delete(id);
    }
  }

  /** Vuelve a consultar el ticket de una guía pendiente. */
  async consultar(u: UsuarioActual, e: EmpresaActual, id: string) {
    const g = aGuia(await this.fila(u, e, id));
    if (g.estado !== 'pendiente' || !g.ticket) throw new ConflictException('La guía no está pendiente de respuesta');
    const { cred } = await this.credenciales(u, e);
    try {
      await this.revisarTicket(u, e, id, cred, String(g.ticket));
    } catch (err) {
      throw new UnprocessableEntityException(err instanceof Error ? err.message : 'No se pudo consultar a SUNAT');
    }
    return this.ver(u, e, id);
  }

  /** Consulta el ticket y guarda el resultado. Devuelve true si SUNAT ya respondió. */
  private async revisarTicket(u: UsuarioActual, e: EmpresaActual, id: string, cred: CredencialesGre, ticket: string): Promise<boolean> {
    const t = await consultarTicket(cred, ticket);
    if (t.codigo === '98') return false;

    let datos: Fila;
    if (t.cdrZipBase64) {
      const cdr = await leerCdr(t.cdrZipBase64);
      const mensaje = [cdr.descripcion, ...cdr.observaciones.map((o) => `Observación: ${o}`)].filter(Boolean).join('\n') || t.error;
      datos = {
        estado: cdr.aceptada ? 'aceptada' : 'rechazada',
        codigo: cdr.codigo || t.codigoError,
        mensaje,
        cdr: t.cdrZipBase64,
        enlace: cdr.enlace,
      };
    } else if (t.codigo === '0') {
      return false; // aceptada pero la constancia aún no está lista
    } else {
      datos = { estado: 'rechazada', codigo: t.codigoError, mensaje: t.error || 'SUNAT rechazó la guía' };
    }
    await this.rpc(u, 'gre_registrar_respuesta', { p_empresa: e.id, p_id: id, p_datos: datos });
    return true;
  }
}

// ─── Controladores ─────────────────────────────────────────────────
@ApiTags('SUNAT')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Empresa-Id', required: true, description: 'UUID de la empresa' })
@RequiereEmpresa()
@Controller({ path: 'sunat', version: '1' })
export class SunatController {
  constructor(private readonly s: SunatService) {}

  @Get('conexion')
  estado(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.estado(u, e);
  }

  @Put('conexion')
  @RequiereEmpresa(Rol.Dueno, Rol.Admin)
  guardar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: ConexionDto) {
    return this.s.guardarConexion(u, e, dto);
  }

  @Delete('conexion')
  @HttpCode(204)
  @RequiereEmpresa(Rol.Dueno, Rol.Admin)
  quitar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.quitarConexion(u, e);
  }

  @Post('conexion/probar')
  @HttpCode(200)
  @RequiereEmpresa(Rol.Dueno, Rol.Admin)
  probar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.probar(u, e);
  }
}

/**
 * Guías de remisión electrónicas (remitente). Los permisos los exige la base de datos (área Logística).
 */
@ApiTags('Guías de remisión')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Empresa-Id', required: true, description: 'UUID de la empresa' })
@RequiereEmpresa()
@Controller({ path: 'guias', version: '1' })
export class GuiasController {
  constructor(private readonly s: SunatService) {}

  @Get()
  listar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.listar(u, e);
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
  crear(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: GuiaDto) {
    return this.s.guardar(u, e, null, dto);
  }

  @Put(':id')
  editar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GuiaDto) {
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

  @Post(':id/consultar')
  @HttpCode(200)
  consultar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.consultar(u, e, id);
  }

  @Post(':id/anular')
  @HttpCode(204)
  anular(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AnularDto) {
    return this.s.anular(u, e, id, dto.motivo);
  }
}

@Module({ controllers: [SunatController, GuiasController, CpeController], providers: [SunatService, CpeService] })
export class SunatModule {}
