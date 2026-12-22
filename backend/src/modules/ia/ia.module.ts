import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  Post,
  Put,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { datosOError, Empresa, RequiereEmpresa, Rol, Usuario, type EmpresaActual, type UsuarioActual } from '../../common/index.js';
import type { Env } from '../../config/env.js';
import { SupabaseService } from '../../database/supabase/supabase.service.js';
import { cifrar, descifrar } from '../sunat/cifrado.js';
import { ErrorIa, leerAvance, leerPlaca, ordenarPasos, redactar } from './gemini.js';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
type Fila = Record<string, unknown>;

const MODELO_POR_DEFECTO = 'gemini-3.6-flash';

// ─── DTOs ───────────────────────────────────────────────────────────
export class ConexionIaDto {
  @ApiPropertyOptional({ enum: ['gemini'] }) @IsOptional() @IsIn(['gemini']) proveedor?: 'gemini';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) @Matches(/^[A-Za-z0-9.\-:]*$/, { message: 'Revisa el nombre del modelo' }) @Transform(recortar) modelo?: string;
  @ApiProperty() @IsString() @MinLength(10) @MaxLength(200) @Transform(recortar) apiKey!: string;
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
        modelo: dto.modelo || MODELO_POR_DEFECTO,
        clave: cifrar(dto.apiKey, clave, e.id),
      },
    });
    return this.estado(u, e);
  }

  async quitar(u: UsuarioActual, e: EmpresaActual) {
    await this.rpc(u, 'ia_quitar', { p_empresa: e.id });
  }

  /** Clave descifrada en memoria (nunca se devuelve al navegador). */
  private async credenciales(u: UsuarioActual, e: EmpresaActual): Promise<{ modelo: string; clave: string }> {
    const c = (await this.rpc(u, 'ia_credenciales', { p_empresa: e.id })) as { modelo: string; clave: string };
    let clave: string;
    try {
      clave = descifrar(c.clave, this.claveServidor(), e.id);
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      throw new UnprocessableEntityException('No se pudo leer la clave de IA guardada. Vuelve a ingresarla en Configuración → Conexión con IA.');
    }
    return { modelo: c.modelo || MODELO_POR_DEFECTO, clave };
  }

  async ocrPlaca(u: UsuarioActual, e: EmpresaActual, dto: OcrPlacaDto) {
    const imagen = dto.imagen.replace(/^data:[^;]+;base64,/, '');
    if (!/^[A-Za-z0-9+/]+=*$/.test(imagen)) throw new BadRequestException('La imagen no es válida.');
    const { modelo, clave } = await this.credenciales(u, e);
    try {
      return await leerPlaca(modelo, clave, imagen, dto.mimeType ?? 'image/jpeg');
    } catch (err) {
      if (err instanceof ErrorIa) throw new UnprocessableEntityException(err.message);
      throw err;
    }
  }

  async ordenarTexto(u: UsuarioActual, e: EmpresaActual, dto: OrdenarTextoDto) {
    const { modelo, clave } = await this.credenciales(u, e);
    try {
      return { texto: await ordenarPasos(modelo, clave, dto.texto) };
    } catch (err) {
      if (err instanceof ErrorIa) throw new UnprocessableEntityException(err.message);
      throw err;
    }
  }

  async redactar(u: UsuarioActual, e: EmpresaActual, dto: RedactarDto) {
    const { modelo, clave } = await this.credenciales(u, e);
    try {
      return { texto: await redactar(modelo, clave, dto.texto) };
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
    const { modelo, clave } = await this.credenciales(u, e);
    try {
      return await leerAvance(modelo, clave, imagenes.map((data) => ({ data, mime })), dto.nota ?? '');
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
  ocrPlaca(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: OcrPlacaDto) {
    return this.s.ocrPlaca(u, e, dto);
  }

  @Post('ordenar-texto')
  @HttpCode(200)
  ordenarTexto(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: OrdenarTextoDto) {
    return this.s.ordenarTexto(u, e, dto);
  }

  @Post('redactar')
  @HttpCode(200)
  redactar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: RedactarDto) {
    return this.s.redactar(u, e, dto);
  }

  @Post('informe-foto')
  @HttpCode(200)
  informeFoto(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual, @Body() dto: AvanceFotoDto) {
    return this.s.leerAvance(u, e, dto);
  }
}

@Module({ controllers: [IaController], providers: [IaService] })
export class IaModule {}
