import { inject, Injectable, signal } from '@angular/core';
import { EmpresaActualService } from '../../../core/empresa/services/empresa-actual.service';
import { RedService } from '../../../core/red/red.service';
import { SupabaseService } from '../../../core/supabase/services/supabase.service';
import { borrarFoto, fotosPendientes, guardarFoto, leerFoto } from '../utils/almacen-fotos';

const BUCKET = 'ope-fotos';
/** Lado mayor de la foto al subirla: se ve nítida en el informe y pesa ~150-300 KB (rápido con datos móviles). */
const LADO_MAX = 1600;
/** Los enlaces firmados vencen; se renuevan antes. */
const VIGENCIA_S = 3600;

/**
 * Fotos de los informes en un bucket PRIVADO de Supabase (carpeta = empresa). Solo las ven los
 * miembros con área técnica o Ventas de esa empresa (lo exige la base de datos); se muestran
 * con enlaces firmados que vencen en una hora. Una foto subida no se reemplaza ni se borra.
 *
 * Sin conexión: la foto/anexo se guarda en este equipo (IndexedDB) con la misma ruta que queda en
 * el informe y se sube sola cuando vuelve la señal. Mientras tanto se muestra desde el blob local.
 */
@Injectable({ providedIn: 'root' })
export class FotosService {
  private readonly supabase = inject(SupabaseService);
  private readonly empresa = inject(EmpresaActualService);
  private readonly red = inject(RedService);
  private readonly enlaces = signal<Record<string, string>>({});
  private readonly pedidos = new Set<string>();
  private vaciando = false;

  constructor() {
    // Al volver la conexión se suben las fotos/anexos que quedaron pendientes en este equipo.
    this.red.cuandoVuelva(() => void this.vaciarPendientes());
    void this.vaciarPendientes();
  }

  /** Comprime la foto y la sube; sin señal la deja guardada en este equipo. Devuelve la ruta para el informe. */
  async subir(ordenId: string, archivo: File): Promise<string> {
    const empresa = this.empresa.id();
    if (!empresa) throw new Error('Sin empresa');
    const blob = await comprimir(archivo);
    const ruta = `${empresa}/${ordenId}/${crypto.randomUUID()}.jpg`;
    await this.guardarOEncolar(ruta, ordenId, blob, 'image/jpeg');
    return ruta;
  }

  /** Sube un anexo del informe (reporte Testo): PDF tal cual, o imagen comprimida. Devuelve ruta y tipo. */
  async subirAnexo(ordenId: string, archivo: File): Promise<{ ruta: string; tipo: 'pdf' | 'imagen' }> {
    const empresa = this.empresa.id();
    if (!empresa) throw new Error('Sin empresa');
    const esPdf = archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
    if (esPdf) {
      const ruta = `${empresa}/${ordenId}/anexos/${crypto.randomUUID()}.pdf`;
      await this.guardarOEncolar(ruta, ordenId, archivo, 'application/pdf');
      return { ruta, tipo: 'pdf' };
    }
    const blob = await comprimir(archivo);
    const ruta = `${empresa}/${ordenId}/anexos/${crypto.randomUUID()}.jpg`;
    await this.guardarOEncolar(ruta, ordenId, blob, 'image/jpeg');
    return { ruta, tipo: 'imagen' };
  }

  /** Sube el blob ya; si no hay señal (o la subida falla por red) lo guarda en este equipo para después. */
  private async guardarOEncolar(ruta: string, ordenId: string, blob: Blob, contentType: string): Promise<void> {
    this.enlaces.update((m) => ({ ...m, [ruta]: URL.createObjectURL(blob) }));
    if (this.red.enLinea()) {
      try {
        const { error } = await (await this.supabase.cliente()).storage.from(BUCKET).upload(ruta, blob, { contentType, upsert: false });
        if (!error) return;
        // Error del servidor (no de red) con señal: no se puede subir este archivo.
        if (navigator.onLine) throw new Error('No se pudo subir el archivo');
      } catch (e) {
        // Si seguimos con señal fue un rechazo real; si no, se cortó la red: se encola.
        if (navigator.onLine) throw e instanceof Error ? e : new Error('No se pudo subir el archivo');
      }
    }
    await guardarFoto({ ruta, ordenId, blob, contentType });
  }

  /** Enlace para mostrar la foto (se pide una vez y se reutiliza). */
  url(ruta: string): string {
    if (!ruta || ruta.startsWith('blob:') || ruta.startsWith('data:')) return ruta;
    const u = this.enlaces()[ruta];
    if (!u && !this.pedidos.has(ruta)) {
      this.pedidos.add(ruta);
      void this.resolver(ruta);
    }
    return u ?? '';
  }

  /** Primero el blob local (si está pendiente de subir), si no el enlace firmado del servidor. */
  private async resolver(ruta: string): Promise<void> {
    const local = await leerFoto(ruta).catch(() => undefined);
    if (local) {
      this.enlaces.update((m) => ({ ...m, [ruta]: URL.createObjectURL(local.blob) }));
      return;
    }
    const { data } = await (await this.supabase.cliente()).storage.from(BUCKET).createSignedUrl(ruta, VIGENCIA_S);
    if (data?.signedUrl) {
      this.enlaces.update((m) => ({ ...m, [ruta]: data.signedUrl }));
      setTimeout(() => this.pedidos.delete(ruta), (VIGENCIA_S - 120) * 1000);
    } else {
      this.pedidos.delete(ruta); // permite reintentar (p. ej. al reconectar)
    }
  }

  /** Enlaces de varias fotos ya listos (para el PDF/Word). Usa el blob local si aún no se subió. */
  async urls(rutas: string[]): Promise<Record<string, string>> {
    const faltan = rutas.filter((r) => !this.enlaces()[r]);
    const remotas: string[] = [];
    for (const r of faltan) {
      const local = await leerFoto(r).catch(() => undefined);
      if (local) this.enlaces.update((m) => ({ ...m, [r]: URL.createObjectURL(local.blob) }));
      else remotas.push(r);
    }
    if (remotas.length) {
      const { data } = await (await this.supabase.cliente()).storage.from(BUCKET).createSignedUrls(remotas, VIGENCIA_S);
      const nuevos: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) nuevos[d.path] = d.signedUrl;
      this.enlaces.update((m) => ({ ...m, ...nuevos }));
    }
    return this.enlaces();
  }

  /** Sube a Supabase las fotos/anexos que quedaron guardados en este equipo y limpia la bandeja. */
  private async vaciarPendientes(): Promise<void> {
    if (this.vaciando || !this.red.enLinea()) return;
    this.vaciando = true;
    try {
      const pendientes = await fotosPendientes().catch(() => [] as Awaited<ReturnType<typeof fotosPendientes>>);
      for (const f of pendientes) {
        try {
          const { error } = await (await this.supabase.cliente()).storage.from(BUCKET).upload(f.ruta, f.blob, { contentType: f.contentType, upsert: true });
          if (!error) await borrarFoto(f.ruta);
          else if (!navigator.onLine) break; // se cortó la red: se reintenta al reconectar
        } catch {
          if (!navigator.onLine) break;
        }
      }
    } finally {
      this.vaciando = false;
    }
  }
}

/** Achica la foto en el celular (lado mayor 1600 px, JPEG 80 %): sube rápido con datos móviles. */
export async function comprimir(archivo: File): Promise<Blob> {
  const img = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAX / Math.max(img.width, img.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(img.width * escala);
  lienzo.height = Math.round(img.height * escala);
  lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  img.close();
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo leer la foto'))), 'image/jpeg', 0.8));
}
