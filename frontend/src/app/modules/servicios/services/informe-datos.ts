import { EmpresaActualService } from '../../../core/empresa/services/empresa-actual.service';
import type { OrdenTrabajo } from '../models/servicios.model';
import { ExpedientesStore } from './expedientes-store.service';
import { FotosService } from './fotos.service';
import type { DatosInformePdf } from './informe-pdf';
import { ServiciosStore } from './servicios-store.service';

/** Servicios necesarios para armar los datos del informe de una orden. */
export interface DepsInforme {
  sim: ServiciosStore;
  empresa: EmpresaActualService;
  fotos: FotosService;
  expedientes: ExpedientesStore;
}

/**
 * Arma los datos comunes al PDF y al Word de una orden, con las fotos ya con enlace firmado.
 * Compartido por el informe técnico (vista) y la lista de Informes para no duplicar la lógica.
 */
export async function construirDatosInforme(o: OrdenTrabajo, d: DepsInforme): Promise<DatosInformePdf> {
  const e = d.empresa.actual();
  const enlaces = await d.fotos.urls(o.informe.fotos.map((f) => f.url));
  const ex = o.expedienteId ? d.expedientes.expediente(o.expedienteId) : undefined;
  return {
    expediente: ex ? { titulo: ex.titulo, ordenCliente: ex.ordenCliente } : undefined,
    orden: { ...o, informe: { ...o.informe, fotos: o.informe.fotos.map((f) => ({ ...f, url: enlaces[f.url] ?? f.url })) } },
    cliente: d.sim.cliente(o.clienteId),
    equipo: d.sim.equipo(o.equipoId),
    tecnicos: o.tecnicos.flatMap((t) => d.sim.tecnico(t) ?? []),
    empresa: { razonSocial: e?.razonSocial ?? 'COLD WORK S.A.C.', ruc: e?.ruc ?? null },
  };
}
