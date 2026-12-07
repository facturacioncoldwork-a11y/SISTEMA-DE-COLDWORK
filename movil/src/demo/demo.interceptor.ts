import { HttpErrorResponse, type HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { mergeMap, of, throwError, timer } from 'rxjs';
import type { OrdenTrabajo } from '../app/modules/ordenes/models/ordenes.model';
import { hoy } from '../app/modules/ordenes/utils/ordenes';
import { EMPRESA, semilla, YO } from './datos-demo';

/**
 * Backend simulado del modo demo: responde en memoria con las MISMAS reglas que la base
 * (versión para no pisar cambios, cierre con firma y nombre, orden cerrada inmutable).
 * Al recargar la página vuelve a los datos iniciales.
 */
const datos = semilla();
const marcas: { id: string; trabajadorId: string; fecha: string; entrada?: string; salida?: string; lugar: string; lugarSalida?: string; pendiente: boolean }[] = [];
const ESPERA_MS = 350;

const ahoraHM = () => new Date().toTimeString().slice(0, 5);

class ErrorDemo {
  constructor(
    readonly status: number,
    readonly message: string,
  ) {}
}

/** Último informe del año (como si el último hecho en Word fuera el 0015). */
let ultimoInforme = 15;

function responder(metodo: string, ruta: string, cuerpo: unknown): unknown {
  const b = (cuerpo ?? {}) as Record<string, unknown>;
  if (metodo === 'GET' && ruta === '/empresas/mias') return [{ id: EMPRESA, razonSocial: 'COLDWORK DEMO S.A.C.', ruc: '20000000000', rol: 'trabajador', areas: ['tecnica'] }];
  if (metodo === 'GET' && ruta === '/operaciones/ordenes') return structuredClone(datos.ordenes);
  if (metodo === 'GET' && ruta === '/operaciones/equipos') return datos.equipos;
  if (metodo === 'GET' && ruta === '/finanzas/terceros') return datos.clientes;
  if (metodo === 'GET' && ruta === '/operaciones/directorio') return datos.personas;

  const orden = /^\/operaciones\/ordenes\/([^/]+)(\/mensajes)?$/.exec(ruta);
  if (orden && orden[2]) {
    const id = orden[1];
    if (metodo === 'GET') return datos.mensajes[id] ?? [];
    const m = { autorId: YO, autor: 'Luis Quispe', texto: String(b['texto'] ?? ''), hora: ahoraHM() };
    (datos.mensajes[id] ??= []).push(m);
    return m;
  }
  if (orden && metodo === 'PUT') {
    const o = datos.ordenes.find((x) => x.id === orden[1]);
    if (!o) throw new ErrorDemo(404, 'No encontrado');
    const nuevo = b['datos'] as Omit<OrdenTrabajo, 'id' | 'numero' | 'version' | 'informeNumero'>;
    if (o.estado === 'cerrada') throw new ErrorDemo(400, 'La orden ya está cerrada y firmada: no se puede cambiar');
    if (o.version !== b['version']) throw new ErrorDemo(409, 'Alguien más cambió esta orden. Recarga para ver los cambios.');
    if (nuevo.estado === 'cerrada' && (!nuevo.informe.firmaCliente || !nuevo.informe.firmaNombre?.trim())) {
      throw new ErrorDemo(400, 'Para cerrar, el cliente debe firmar y escribir su nombre');
    }
    // Igual que la base de datos: el N.° de informe del año se asigna al cerrar
    const informeNumero = nuevo.estado === 'cerrada' ? `${String(++ultimoInforme).padStart(4, '0')}-${new Date().getFullYear()}` : undefined;
    Object.assign(o, structuredClone(nuevo), { hora: nuevo.hora ?? '', version: o.version + 1, informeNumero });
    return { numero: o.numero, version: o.version, informeNumero: informeNumero ?? null };
  }

  if (metodo === 'GET' && ruta === '/asistencia/horario') {
    return { entrada: '08:00', salida: '17:00', metodos: ['gps', 'codigo'], oficinaLat: -12.05, oficinaLng: -77.04, radioOficina: 150 };
  }
  if (metodo === 'GET' && ruta.startsWith('/asistencia/marcas')) return { marcas, ausencias: [] };
  if (metodo === 'POST' && ruta === '/asistencia/marcar') {
    if (b['metodo'] === 'codigo' && !/^\d{6}$/.test(String(b['codigo'] ?? ''))) throw new ErrorDemo(400, 'El código tiene 6 dígitos');
    const lugar = b['metodo'] === 'gps' ? 'En campo' : 'Oficina';
    const d = hoy();
    let m = marcas.find((x) => x.trabajadorId === YO && x.fecha === d);
    if (m?.salida) throw new ErrorDemo(400, 'Ya marcaste entrada y salida hoy');
    const hora = ahoraHM();
    if (!m) {
      m = { id: crypto.randomUUID(), trabajadorId: YO, fecha: d, entrada: hora, lugar, pendiente: false };
      marcas.push(m);
      return { accion: 'entrada', hora, lugar };
    }
    m.salida = hora;
    m.lugarSalida = lugar;
    return { accion: 'salida', hora, lugar };
  }
  throw new ErrorDemo(404, `Demo: ${metodo} ${ruta} no está simulado`);
}

export const demoInterceptor: HttpInterceptorFn = (req) => {
  const ruta = new URL(req.url).pathname.replace(/^\/api\/v1/, '');
  return timer(ESPERA_MS).pipe(
    mergeMap(() => {
      try {
        return of(new HttpResponse({ status: 200, body: responder(req.method, ruta, req.body), url: req.url }));
      } catch (e) {
        if (!(e instanceof ErrorDemo)) console.error('Demo:', e);
        const err = e instanceof ErrorDemo ? e : new ErrorDemo(500, 'Error del demo');
        return throwError(() => new HttpErrorResponse({ status: err.status, error: { message: err.message }, url: req.url }));
      }
    }),
  );
};
