import {
  BadRequestException,
  Body,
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
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { datosOError, Empresa, RequiereEmpresa, Rol, Usuario, type EmpresaActual, type UsuarioActual } from '../../common/index.js';
import type { Env } from '../../config/env.js';
import { SupabaseService } from '../../database/supabase/supabase.service.js';
import { cifrar, descifrar } from '../sunat/cifrado.js';
import { asistenteInforme, ErrorIa, leerAvance, leerPlaca, leerTesto, ordenarPasos, redactar, type Conexion, type InformeEditable } from './gemini.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
type Fila = Record<string, unknown>;

/** Proveedores soportados: Gemini, cualquiera compatible con OpenAI, o Claude (Anthropic). */
const PROVEEDORES = ['gemini', 'openai', 'claude'] as const;

/**
 * Freno dedicado para los endpoints que llaman al modelo de IA (más estricto que el global):
 * evita que un usuario dispare muchas peticiones seguidas y sature la cuota del proveedor.
 * 20 llamadas por minuto por IP; el resto de endpoints (conexión, preferencias) usan el tope global.
 */
const FRENO_IA = { default: { limit: 20, ttl: 60_000 } };

// ─── DTOs ───────────────────────────────────────────────────────────
export class ConexionIaDto {
  @ApiPropertyOptional({ enum: PROVEEDORES }) @IsOptional() @IsIn(PROVEEDORES) proveedor?: (typeof PROVEEDORES)[number];
  @ApiPropertyOptional({ description: 'Nombre del modelo (p. ej. gemini-flash-latest, gpt-4o-mini, claude-3-5-haiku-latest)' })
  @IsOptional() @IsString() @MaxLength(80) @Matches(/^[A-Za-z0-9._\-:/]*$/, { message: 'Revisa el nombre del modelo' }) @Transform(recortar) modelo?: string;
  @ApiPropertyOptional({ description: 'URL base del proveedor (solo para servicios compatibles con OpenAI). Vacío = la oficial.' })
  @IsOptional() @IsString() @MaxLength(200) @Matches(/^https:\/\/\S+$/, { message: 'La URL debe empezar por https://' }) @Transform(recortar) url?: string;
  @ApiProperty() @IsString() @MinLength(10) @MaxLength(300) @Transform(recortar) apiKey!: string;
}

export class OcrPlacaDto {
  @ApiProperty({ description: 'Imagen de la placa en base64 (sin encabezado data:)' })
  @IsString()
  @MaxLength(1_200_000, { message: 'La foto es demasiado grande; tómala más liviana.' })
  imagen!: string;

  @ApiPropertyOptional({ enum: ['image/jpeg', 'image/png', 'image/webp'] })
  @IsOptional()
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
}

export class OrdenarTextoDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(4000) @Transform(recortar) texto!: string;
}

export class RedactarDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(4000) @Transform(recortar) texto!: string;
}

export class AvanceFotoDto {
  @ApiProperty({ description: 'Fotos del avance en base64 (sin encabezado data:)', isArray: true, type: String })
  @IsArray()
  @ArrayMaxSize(3, { message: 'Sube hasta 3 fotos.' })
  @IsString({ each: true })
  @MaxLength(1_200_000, { each: true, message: 'Una foto es demasiado grande; tómala más liviana.' })
  imagenes!: string[];

  @ApiPropertyOptional({ enum: ['image/jpeg', 'image/png', 'image/webp'] })
  @IsOptional()
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';

  @ApiPropertyOptional({ description: 'Nota opcional que el técnico escribe junto a las fotos' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(recortar)
  nota?: string;
}

export class AsistenteInformeDto {
  @ApiProperty({ description: 'Instrucción en lenguaje natural para el informe' })
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  @Transform(recortar)
  instruccion!: string;

  @ApiProperty({ description: 'Informe editable (diagnostico, trabajos, recomendaciones, areas, cuadros, contexto) en JSON' })
  @IsString()
  @MaxLength(20000, { message: 'El informe es demasiado extenso para el asistente.' })
  informe!: string;
}

export class PreferenciaDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(300) @Transform(recortar) texto!: string;
  @ApiPropertyOptional({ enum: ['empresa', 'tecnico'] }) @IsOptional() @IsIn(['empresa', 'tecnico']) ambito?: 'empresa' | 'tecnico';
}

export class LeerTestoDto {
  @ApiProperty({ description: 'Reporte del instrumento (PDF o imagen) en base64 (sin encabezado data:)' })
  @IsString()
  @MaxLength(2_800_000, { message: 'El archivo es demasiado grande; súbelo más liviano.' })
  archivo!: string;

  @ApiProperty({ enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] })
  @IsIn(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  mimeType!: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
}

@Injectable()
export class IaService {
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
    if (!k) throw new ServiceUnavailableException('El servidor aún no tiene configurada la clave de cifrado (SUNAT_CLAVE_CIFRADO).');
    return k;
  }

  estado(u: UsuarioActual, e: EmpresaActual) {
    return this.rpc(u, 'ia_estado', { p_empresa: e.id });
  }

  async guardar(u: UsuarioActual, e: EmpresaActual, dto: ConexionIaDto) {
    const clave = this.claveServidor();
    await this.rpc(u, 'ia_guardar', {
      p_empresa: e.id,
      p_datos: {
        proveedor: dto.proveedor ?? 'gemini',
        modelo: dto.modelo || '',
        url: dto.url || null,
        clave: cifrar(dto.apiKey, clave, e.id),
      },
    });
    return this.estado(u, e);
  }

  async quitar(u: UsuarioActual, e: EmpresaActual) {
    await this.rpc(u, 'ia_quitar', { p_empresa: e.id });
  }

  /** Conexión con la clave descifrada en memoria (nunca se devuelve al navegador). */
  private async credenciales(u: UsuarioActual, e: EmpresaActual): Promise<Conexion> {
    const c = (await this.rpc(u, 'ia_credenciales', { p_empresa: e.id })) as { proveedor?: string; modelo?: string; url?: string | null; clave: string };
    let clave: string;
    try {
      clave = descifrar(c.clave, this.claveServidor(), e.id);
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      throw new UnprocessableEntityException('No se pudo leer la clave de IA guardada. Vuelve a ingresarla en Configuración → Conexión con IA.');
    }
    return { proveedor: c.proveedor || 'gemini', modelo: c.modelo || '', url: c.url ?? null, clave };
  }

  async ocrPlaca(u: UsuarioActual, e: EmpresaActual, dto: OcrPlacaDto) {
    const imagen = dto.imagen.replace(/^data:[^;]+;base64,/, '');
    if (!/^[A-Za-z0-9+/]+=*$/.test(imagen)) throw new BadRequestException('La imagen no es válida.');
    const cx = await this.credenciales(u, e);
    try {
      return await leerPlaca(cx, imagen, dto.mimeType ?? 'image/jpeg');
    } catch (err) {
      if (err instanceof ErrorIa) throw new UnprocessableEntityException(err.message);
      throw err;
    }
  }

  async ordenarTexto(u: UsuarioActual, e: EmpresaActual, dto: OrdenarTextoDto) {
    const cx = await this.credenciales(u, e);
    try {
      return { texto: await ordenarPasos(cx, dto.texto) };
    } catch (err) {
      if (err instanceof ErrorIa) throw new UnprocessableEntityException(err.message);
      throw err;
    }
  }

  async redactar(u: UsuarioActual, e: EmpresaActual, dto: RedactarDto) {
    const cx = await this.credenciales(u, e);
    try {
      return { texto: await redactar(cx, dto.texto) };
    } catch (err) {
      if (err instanceof ErrorIa) throw new UnprocessableEntityException(err.message);
      throw err;
    }
  }

  async leerAvance(u: UsuarioActual, e: EmpresaActual, dto: AvanceFotoDto) {
    const mime = dto.mimeType ?? 'image/jpeg';
    const imagenes = dto.imagenes.map((img) => img.replace(/^data:[^;]+;base64,/, ''));
    if (!imagenes.length) throw new BadRequestException('Sube al menos una foto.');
    if (imagenes.some((img) => !/^[A-Za-z0-9+/]+=*$/.test(img))) throw new BadRequestException('Una imagen no es válida.');
    const cx = await this.credenciales(u, e);
    try {
      return await leerAvance(cx, imagenes.map((data) => ({ data, mime })), dto.nota ?? '');
    } catch (err) {
      if (err instanceof ErrorIa) throw new UnprocessableEntityException(err.message);
      throw err;
    }
  }

  /** Asistente conversacional del informe: aplica la instrucción respetando las preferencias aprendidas. */
  async asistenteInforme(u: UsuarioActual, e: EmpresaActual, dto: AsistenteInformeDto) {
    const cx = await this.credenciales(u, e);
    let parsed: (InformeEditable & { contexto?: { equipo?: string; tipo?: string } }) | null = null;
    try {
      parsed = JSON.parse(dto.informe) as InformeEditable & { contexto?: { equipo?: string; tipo?: string } };
    } catch {
      throw new BadRequestException('No se pudo leer el informe.');
    }
    if (!parsed || typeof parsed !== 'object') throw new BadRequestException('No se pudo leer el informe.');

    const filas = (await this.rpc(u, 'ia_prefs_listar', { p_empresa: e.id })) as { texto?: string }[];
    const preferencias = Array.isArray(filas) ? filas.map((f) => f?.texto ?? '').filter((p) => p.trim()) : [];

    let salida;
    try {
      salida = await asistenteInforme(cx, {
        informe: {
          diagnostico: parsed.diagnostico,
          trabajos: parsed.trabajos,
          recomendaciones: parsed.recomendaciones,
          areas: parsed.areas,
          cuadros: parsed.cuadros,
        },
        contexto: parsed.contexto,
        instruccion: dto.instruccion,
        preferencias,
      });
    } catch (err) {
      if (err instanceof ErrorIa) throw new UnprocessableEntityException(err.message);
      throw err;
    }

    let aprendido = '';
    if (salida.preferenciaAprendida) {
      try {
        await this.rpc(u, 'ia_prefs_agregar', { p_empresa: e.id, p_texto: salida.preferenciaAprendida, p_ambito: 'tecnico', p_origen: 'ia' });
        aprendido = salida.preferenciaAprendida;
      } catch {
        // Si falla guardar la preferencia (p. ej. duplicada), no se bloquea el cambio del informe.
      }
    }
    return { cambios: salida.cambios, mensaje: salida.mensaje, aprendido };
  }

  listarPreferencias(u: UsuarioActual, e: EmpresaActual) {
    return this.rpc(u, 'ia_prefs_listar', { p_empresa: e.id });
  }

  async agregarPreferencia(u: UsuarioActual, e: EmpresaActual, dto: PreferenciaDto) {
    await this.rpc(u, 'ia_prefs_agregar', { p_empresa: e.id, p_texto: dto.texto, p_ambito: dto.ambito ?? 'tecnico', p_origen: 'manual' });
    return this.listarPreferencias(u, e);
  }

  async quitarPreferencia(u: UsuarioActual, id: string) {
    await this.rpc(u, 'ia_prefs_quitar', { p_id: id });
  }

  async leerTesto(u: UsuarioActual, e: EmpresaActual, dto: LeerTestoDto) {
    const archivo = dto.archivo.replace(/^data:[^;]+;base64,/, '');
    if (!/^[A-Za-z0-9+/]+=*$/.test(archivo)) throw new BadRequestException('El archivo no es válido.');
    const cx = await this.credenciales(u, e);
    try {
      return await leerTesto(cx, { data: archivo, mime: dto.mimeType });
    } catch (err) {
      if (err instanceof ErrorIa) throw new UnprocessableEntityException(err.message);
      throw err;
    }
  }
}

@ApiTags('IA')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Empresa-Id', required: true, description: 'UUID de la empresa' })
@RequiereEmpresa()
@Controller({ path: 'ia', version: '1' })
export class IaController {
  constructor(private readonly s: IaService) {}

  @Get('conexion')
  estado(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.estado(u, e);
  }

  @Put('conexion')
  @RequiereEmpresa(Rol.Dueno, Rol.Admin)
  guardar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: ConexionIaDto) {
    return this.s.guardar(u, e, dto);
  }

  @Delete('conexion')
  @HttpCode(204)
  @RequiereEmpresa(Rol.Dueno, Rol.Admin)
  quitar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.quitar(u, e);
  }

  @Post('ocr-placa')
  @HttpCode(200)
  @Throttle(FRENO_IA)
  ocrPlaca(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: OcrPlacaDto) {
    return this.s.ocrPlaca(u, e, dto);
  }

  @Post('ordenar-texto')
  @HttpCode(200)
  @Throttle(FRENO_IA)
  ordenarTexto(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: OrdenarTextoDto) {
    return this.s.ordenarTexto(u, e, dto);
  }

  @Post('redactar')
  @HttpCode(200)
  @Throttle(FRENO_IA)
  redactar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: RedactarDto) {
    return this.s.redactar(u, e, dto);
  }

  @Post('informe-foto')
  @HttpCode(200)
  @Throttle(FRENO_IA)
  informeFoto(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: AvanceFotoDto) {
    return this.s.leerAvance(u, e, dto);
  }

  @Post('asistente-informe')
  @HttpCode(200)
  @Throttle(FRENO_IA)
  asistenteInforme(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: AsistenteInformeDto) {
    return this.s.asistenteInforme(u, e, dto);
  }

  @Get('preferencias')
  preferencias(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.s.listarPreferencias(u, e);
  }

  @Post('preferencias')
  @HttpCode(200)
  agregarPreferencia(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: PreferenciaDto) {
    return this.s.agregarPreferencia(u, e, dto);
  }

  @Delete('preferencias/:id')
  @HttpCode(204)
  quitarPreferencia(@Usuario() u: UsuarioActual, @Param('id', ParseUUIDPipe) id: string) {
    return this.s.quitarPreferencia(u, id);
  }

  @Post('leer-testo')
  @HttpCode(200)
  @Throttle(FRENO_IA)
  leerTesto(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: LeerTestoDto) {
    return this.s.leerTesto(u, e, dto);
  }
}

@Module({ controllers: [IaController], providers: [IaService] })
export class IaModule {}
