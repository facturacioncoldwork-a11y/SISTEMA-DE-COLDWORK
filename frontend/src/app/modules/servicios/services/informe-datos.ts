import { EmpresaActualService } from '../../../core/empresa/services/empresa-actual.service';
import type { Anexo, OrdenTrabajo } from '../models/servicios.model';
import { pdfAImagenes } from '../utils/pdf-imagenes';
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
    anexos: await resolverAnexos(o.informe.anexos ?? [], d.fotos),
  };
}

/** Convierte una imagen (URL firmada) a dataURL JPEG, para incrustarla en el PDF/Word. */
async function imagenADataUrl(url: string): Promise<string | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
}

/** Resuelve los anexos a páginas JPEG (dataURL): los PDF se rasterizan y las imágenes se convierten. */
async function resolverAnexos(anexos: Anexo[], fotos: FotosService): Promise<{ nombre: string; paginas: string[] }[] | undefined> {
  if (!anexos.length) return undefined;
  const mapa = await fotos.urls(anexos.map((a) => a.ruta));
  const salida: { nombre: string; paginas: string[] }[] = [];
  for (const a of anexos) {
    const url = mapa[a.ruta] ?? fotos.url(a.ruta);
    if (!url) continue;
    try {
      if (a.tipo === 'pdf') {
        const buf = await (await fetch(url)).arrayBuffer();
        const paginas = (await pdfAImagenes(buf)).slice(0, 30);
        if (paginas.length) salida.push({ nombre: a.nombre, paginas });
      } else {
        const img = await imagenADataUrl(url);
        if (img) salida.push({ nombre: a.nombre, paginas: [img] });
      }
    } catch (e) {
      // Si un anexo falla al resolverse, se omite y el resto del informe se genera igual.
      console.error('[anexo] fallo al resolver', a.nombre, a.tipo, e);
    }
  }
  return salida.length ? salida : undefined;
}
