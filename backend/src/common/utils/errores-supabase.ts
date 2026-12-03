import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

export interface ErrorPostgrest {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

/**
 * Convierte un error de Supabase/PostgREST en una respuesta HTTP clara.
 * Códigos: https://postgrest.org/en/stable/references/errors.html
 */
export function aHttp(error: ErrorPostgrest): HttpException {
  // Supabase no responde (caído, red, DNS): 503 para que el balanceador/cliente reintente
  if (!error.code && /fetch failed|network|ECONNREFUSED|ETIMEDOUT|ENOTFOUND/i.test(error.message ?? '')) {
    return new ServiceUnavailableException('La base de datos no está disponible, intenta en unos segundos');
  }
  switch (error.code) {
    case '42501': // RLS / permiso denegado
      return new ForbiddenException(mensajePermiso(error.message));
    case 'PGRST116': // .single() sin filas
      return new NotFoundException('No encontrado');
    case 'PGRST301':
    case 'PGRST302':
      return new UnauthorizedException('Sesión inválida o vencida');
    case '23505':
      return new ConflictException('Ya existe un registro con esos datos');
    case '23503':
      return new ConflictException('El registro está relacionado con otros datos');
    // Datos que no cumplen una regla de la tabla: mensaje claro, sin nombres internos
    // de tablas ni restricciones (no se le da pistas de la estructura a un atacante)
    case '23502':
      return new BadRequestException('Falta un dato obligatorio');
    case '23514':
      return new BadRequestException('Algún dato no es válido (revisa importes, fechas y códigos)');
    case '22P02':
      return new BadRequestException('Formato de dato inválido');
    case '22001':
      return new BadRequestException('Un texto es demasiado largo');
    case '22007':
    case '22008':
      return new BadRequestException('Fecha inválida');
    case '22003':
      return new BadRequestException('Un importe es demasiado grande');
    case 'P0001': // raise exception desde una función SQL: mensaje pensado para el usuario
      return new BadRequestException(error.message);
    // Códigos que usan NUESTRAS funciones SQL (`raise ... using errcode`) con un mensaje en español
    // para el usuario. Si el texto es técnico (lo lanzó Postgres), se responde uno genérico.
    case '22023': // dato inválido (ej. "Para cerrar, el cliente debe firmar")
      return new BadRequestException(mensajePropio(error.message, 'Algún dato no es válido'));
    case '40001': // otra persona cambió el registro (control de versión)
      return new ConflictException(mensajePropio(error.message, 'Alguien más cambió este registro. Recarga para ver los cambios.'));
    case 'P0002': // no encontrado dentro de una función
      return new NotFoundException(mensajePropio(error.message, 'No encontrado'));
    default:
      return new InternalServerErrorException('Error al consultar la base de datos');
  }
}

/**
 * Mensaje de un permiso denegado: si viene de nuestras funciones SQL (ya está en español y
 * pensado para el usuario, ej. "envíalo al dueño") se usa; si es el texto técnico de Postgres, uno genérico.
 */
function mensajePermiso(mensaje: string | undefined): string {
  const tecnico = !mensaje || /permission denied|row-level security|violates|policy/i.test(mensaje);
  return tecnico ? 'No tienes permiso para esta acción' : mensaje;
}

/** Mensaje de nuestras funciones SQL (español, para el usuario); si parece texto técnico de Postgres, el genérico. */
function mensajePropio(mensaje: string | undefined, generico: string): string {
  const tecnico = !mensaje || /could not|invalid|parameter|serializ|relation|column|function|constraint/i.test(mensaje);
  return tecnico ? generico : mensaje;
}

/** Lanza si Supabase devolvió error; si no, devuelve los datos. */
export function datosOError<T>(r: { data: T | null; error: ErrorPostgrest | null }): T {
  if (r.error) throw aHttp(r.error);
  return r.data as T;
}
