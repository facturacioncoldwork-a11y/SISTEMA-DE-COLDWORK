import type { Entrega } from '../../rendiciones/services/rendiciones-api.service';
import type { Guia } from '../services/guias-api.service';
import { nivelStock, type Llegada, type OrdenCompra, type Producto } from './logistica.model';
import { diaLocal, diasEntre, seguimiento } from './plazos';

/** Un aviso de la campana de Logística. */
export interface Aviso {
  id: string;
  icono: string;
  titulo: string;
  detalle: string;
  /** Se pinta en rojo: hay que hacer algo ya. */
  urgente: boolean;
  /** Botón: a dónde lleva. */
  boton: string;
  ruta: string;
  params?: Record<string, string>;
}

export interface DatosAvisos {
  productos: Producto[];
  ordenes: OrdenCompra[];
  llegadas: Llegada[];
  guias: Guia[];
  rendiciones: Entrega[];
}

/** Días que una novedad se queda en la campana. */
const DIAS_NOVEDAD = 7;

/** La compra que ya trae este producto (borrador, enviada o a medio llegar). */
export function pedidoDe(productoId: string, ordenes: OrdenCompra[]): OrdenCompra | undefined {
  const abiertas = ordenes.filter(
    (o) =>
      ['borrador', 'enviada', 'parcial'].includes(o.estado) &&
      o.items.some((i) => i.productoId === productoId && i.cantidadRecibida < i.cantidad),
  );
  // Una orden ya enviada dice más que un borrador
  return abiertas.find((o) => o.estado !== 'borrador') ?? abiertas[0];
}

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Lo que falta resolver. Sale del estado actual: al resolverlo, el aviso desaparece solo. */
export function porResolver(d: DatosAvisos, hoy: string): Aviso[] {
  const orden = (o: OrdenCompra) => ({
    boton: o.estado === 'borrador' ? 'Revisar y enviar' : 'Ver la orden',
    ruta: '/logistica/ordenes-compra',
    params: { ver: o.id },
  });
  const pedir = (p: Producto) => ({
    boton: 'Pedir',
    ruta: '/logistica/ordenes-compra',
    params: { producto: p.id },
  });

  const atrasadas = d.ordenes
    .filter((o) => o.estado === 'enviada' || o.estado === 'parcial')
    .map((o) => ({ o, s: seguimiento(o, hoy) }))
    .filter((x) => x.s.llegada === 'atrasada')
    .map(({ o, s }) => ({
      id: `atrasada:${o.id}`,
      icono: 'pi pi-truck',
      titulo: `${o.proveedor.razonSocial} no ha llegado`,
      detalle: `${o.codigo}, ${minuscula(s.textoLlegada)}`,
      urgente: true,
      ...orden(o),
    }));

  const conMinimo = d.productos.filter((p) => p.activo && p.stockMinimo > 0);
  const agotados = conMinimo
    .filter((p) => p.stockTotal <= 0)
    .map((p) => {
      const o = pedidoDe(p.id, d.ordenes);
      return {
        id: `agotado:${p.id}`,
        icono: 'pi pi-box',
        titulo: `${p.nombre} se agotó`,
        detalle: !o
          ? 'Todavía no está pedido'
          : o.estado === 'borrador'
            ? `El pedido ${o.codigo} sigue en borrador`
            : `${o.codigo}, ${minuscula(seguimiento(o, hoy).textoLlegada)}`,
        urgente: true,
        ...(o ? orden(o) : pedir(p)),
      };
    });

  const rechazadas = d.guias
    .filter((g) => g.estado === 'rechazada')
    .map((g) => ({
      id: `guia-rechazada:${g.id}`,
      icono: 'pi pi-file-excel',
      titulo: `SUNAT rechazó la guía ${g.numero}`,
      detalle: g.sunatMensaje || 'Corrígela y vuelve a enviarla',
      urgente: true,
      boton: 'Ver las guías',
      ruta: '/logistica/guias',
    }));

  const bajos = conMinimo
    .filter((p) => nivelStock(p.stockTotal, p.stockMinimo) === 'critico')
    .filter((p) => !pedidoDe(p.id, d.ordenes))
    .map((p) => ({
      id: `bajo:${p.id}`,
      icono: 'pi pi-box',
      titulo: `Queda poco: ${p.nombre}`,
      detalle: `Hay ${p.stockTotal} ${p.unidad} y el mínimo es ${p.stockMinimo}`,
      urgente: false,
      ...pedir(p),
    }));

  const viajes = d.rendiciones
    .filter((r) => r.estado === 'observada' || (r.estado === 'abierta' && r.hasta < hoy))
    .map((r) => ({
      id: `viaje-${r.estado}:${r.id}`,
      icono: 'pi pi-wallet',
      titulo: r.estado === 'observada' ? 'Tu rendición tiene observaciones' : 'Te falta rendir un viaje',
      detalle: `${r.numero}, ${r.motivo}`,
      urgente: r.estado === 'observada',
      boton: r.estado === 'observada' ? 'Corregir' : 'Rendir',
      ruta: `/rendiciones/${r.id}`,
    }));

  return [...atrasadas, ...agotados, ...rechazadas, ...bajos, ...viajes];
}

/** Lo que pasó en los últimos días, lo más reciente primero. */
export function novedades(d: DatosAvisos, hoy: string): Aviso[] {
  const hace = (fecha: string) => diasEntre(diaLocal(fecha), hoy);
  const cuando = (n: number) => (n <= 0 ? 'Hoy' : n === 1 ? 'Ayer' : `Hace ${n} días`);

  const llegadas = d.llegadas.map((l) => {
    const orden = l.orden && d.ordenes.find((o) => o.id === l.orden!.id);
    return {
      fecha: l.fecha,
      aviso: {
        id: `llegada:${l.id}`,
        icono: 'pi pi-download',
        titulo: l.orden
          ? orden?.estado === 'parcial'
            ? `Llegó una parte de la ${l.orden.codigo}`
            : `Llegó la ${l.orden.codigo}`
          : `Ingreso ${l.codigo} registrado`,
        detalle: `${l.proveedor?.razonSocial ?? 'Ingreso directo'}, a ${l.almacen.nombre}`,
        urgente: false,
        ...(l.orden
          ? { boton: 'Ver la orden', ruta: '/logistica/ordenes-compra', params: { ver: l.orden.id } }
          : { boton: 'Ver las llegadas', ruta: '/logistica/llegadas' }),
      },
    };
  });

  const guias = d.guias
    .filter((g) => g.estado === 'aceptada')
    .map((g) => ({
      fecha: g.enviadoEn ?? g.creadoEn,
      aviso: {
        id: `guia-aceptada:${g.id}`,
        icono: 'pi pi-file-check',
        titulo: `SUNAT aceptó la guía ${g.numero}`,
        detalle: 'Ya puedes imprimirla',
        urgente: false,
        boton: 'Ver las guías',
        ruta: '/logistica/guias',
      },
    }));

  return [...llegadas, ...guias]
    .filter((x) => hace(x.fecha) <= DIAS_NOVEDAD)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .slice(0, 15)
    .map(({ fecha, aviso }) => ({ ...aviso, detalle: `${aviso.detalle}. ${cuando(hace(fecha))}` }));
}
