import { BadRequestException, Controller, Get, Injectable, Logger, Module, Query, ServiceUnavailableException } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';

/** Tipo de cambio SBS (S/ por US$) de un día. */
export interface TipoCambio {
  /** Día al que corresponde (el último publicado en o antes de la fecha pedida). */
  fecha: string;
  compra: number;
  venta: number;
  fuente: string;
}

const MESES: Record<string, string> = {
  ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06',
  jul: '07', ago: '08', set: '09', sep: '09', oct: '10', nov: '11', dic: '12',
};

/** "01.Dic.26" → "2026-12-01" (formato de los periodos del BCRP). */
export function fechaBcrp(nombre: string): string | null {
  const m = /^(\d{2})\.([A-Za-z]{3})\.(\d{2})$/.exec(nombre.trim());
  const mes = m && MESES[m[2].toLowerCase()];
  return m && mes ? `20${m[3]}-${mes}-${m[1]}` : null;
}

/**
 * Del JSON del BCRP (series compra y venta SBS) toma el último día publicado en o antes de `hasta`.
 * Los días sin publicación (feriados, fines de semana, aún no publicado) vienen como "n.d.":
 * como indica SUNAT, se usa el último tipo de cambio publicado.
 */
export function ultimoPublicado(json: unknown, hasta: string): TipoCambio | null {
  const periodos = (json as { periods?: { name?: string; values?: string[] }[] })?.periods;
  if (!Array.isArray(periodos)) return null;
  let mejor: TipoCambio | null = null;
  for (const p of periodos) {
    const fecha = fechaBcrp(String(p?.name ?? ''));
    const [c, v] = (p?.values ?? []).map((x) => Number(x));
    if (!fecha || fecha > hasta || !(c > 0 && c < 100) || !(v > 0 && v < 100)) continue;
    if (!mejor || fecha > mejor.fecha) mejor = { fecha, compra: c, venta: v, fuente: 'SBS (publicado por el BCRP)' };
  }
  return mejor;
}

/**
 * El BCRP a veces pega avisos HTML de su servidor después del JSON: se corta en el primer "<"
 * (el JSON de las series nunca lo contiene). Devuelve null si no se puede leer.
 */
export function leerJsonBcrp(texto: string): unknown {
  try {
    return JSON.parse(texto.split('<')[0].trim());
  } catch {
    return null;
  }
}

/** Fecha de hoy en Lima (AAAA-MM-DD). */
export function hoyLima(ahora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(ahora);
}

function restarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class TipoCambioService {
  private readonly log = new Logger(TipoCambioService.name);
  /** Caché por fecha: el BCRP se consulta pocas veces aunque haya muchos usuarios. */
  private readonly cache = new Map<string, { valor: TipoCambio; expira: number }>();
  private readonly enCurso = new Map<string, Promise<TipoCambio>>();

  async obtener(fechaPedida?: string): Promise<TipoCambio> {
    const hoy = hoyLima();
    if (fechaPedida !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(fechaPedida)) throw new BadRequestException('Fecha inválida');
    const fecha = !fechaPedida || fechaPedida > hoy ? hoy : fechaPedida;
    if (fecha < '2000-01-01') throw new BadRequestException('Fecha inválida');

    const guardado = this.cache.get(fecha);
    if (guardado && guardado.expira > Date.now()) return guardado.valor;
    const pendiente = this.enCurso.get(fecha);
    if (pendiente) return pendiente;

    const consulta = this.consultar(fecha)
      .then((valor) => {
        // Días pasados casi no cambian; el de hoy puede publicarse más tarde
        const vida = fecha < hoy ? 7 * 24 * 3600_000 : 30 * 60_000;
        if (this.cache.size > 500) this.cache.clear();
        this.cache.set(fecha, { valor, expira: Date.now() + vida });
        return valor;
      })
      .finally(() => this.enCurso.delete(fecha));
    this.enCurso.set(fecha, consulta);
    return consulta;
  }

  private async consultar(fecha: string): Promise<TipoCambio> {
    const url = `https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04639PD-PD04640PD/json/${restarDias(fecha, 20)}/${fecha}`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`BCRP respondió ${r.status}`);
      const tc = ultimoPublicado(leerJsonBcrp((await r.text()).slice(0, 200_000)), fecha);
      if (!tc) throw new Error('Sin tipo de cambio publicado');
      return tc;
    } catch (e) {
      this.log.warn(`No se pudo consultar el tipo de cambio: ${e instanceof Error ? e.message : String(e)}`);
      throw new ServiceUnavailableException('No se pudo consultar el tipo de cambio. Escríbelo a mano.');
    }
  }
}

/**
 * Tipo de cambio SBS del día (el que usa SUNAT), tomado de la API pública del BCRP.
 * Solo se propone: cada pantalla deja cambiarlo a mano.
 */
@ApiTags('Tipo de cambio')
@ApiBearerAuth()
@Controller({ path: 'tipo-cambio', version: '1' })
export class TipoCambioController {
  constructor(private readonly servicio: TipoCambioService) {}

  @Get()
  @ApiQuery({ name: 'fecha', required: false, example: '2026-12-09' })
  obtener(@Query('fecha') fecha?: string) {
    return this.servicio.obtener(fecha || undefined);
  }
}

@Module({ controllers: [TipoCambioController], providers: [TipoCambioService] })
export class TipoCambioModule {}
