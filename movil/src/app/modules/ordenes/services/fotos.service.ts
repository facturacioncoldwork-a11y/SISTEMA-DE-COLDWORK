import { inject, Injectable, signal } from '@angular/core';
import { Camera } from '@capacitor/camera';
import { EmpresaActualService } from '../../../core/empresa/empresa-actual.service';
import { RedService } from '../../../core/red/red.service';
import { SupabaseService } from '../../../core/supabase/supabase.service';
import { borrarFoto, fotosPendientes, guardarFoto, leerFoto } from '../utils/almacen-fotos';

const BUCKET = 'ope-fotos';
/** Lado mayor al subir: nítida en el informe y ~150-300 KB (rápido con datos móviles). */
const LADO_MAX = 1600;
const VIGENCIA_S = 3600;

/**
 * Fotos del informe: cámara o galería del celular → se comprimen → bucket PRIVADO de Supabase
 * (carpeta = empresa; la base solo deja subir y ver al área técnica o Ventas). Igual que la web:
 * una foto subida no se reemplaza ni se borra del almacenamiento.
 *
 * Sin señal: la foto se guarda en el celular (IndexedDB) con la misma ruta que queda en el informe
 * y se sube sola cuando vuelve la conexión. Mientras tanto se muestra desde el blob local.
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
    this.red.cuandoVuelva(() => void this.vaciarPendientes());
    void this.vaciarPendientes();
  }

  /** Abre la cámara. Devuelve null si el técnico cancela. */
  async tomar(): Promise<Blob | null> {
    try {
      const r = await Camera.takePhoto({ quality: 85, correctOrientation: true, saveToGallery: false, webUseInput: true });
      return r.webPath ? await (await fetch(r.webPath)).blob() : null;
    } catch (e) {
      if (esCancelacion(e)) return null;
      throw new Error('No se pudo abrir la cámara. Revisa el permiso de cámara de la app.', { cause: e });
    }
  }

  /** Elige fotos de la galería (máximo 6 a la vez). */
  async elegir(): Promise<Blob[]> {
    try {
      const r = await Camera.chooseFromGallery({ allowMultipleSelection: true, limit: 6, quality: 85, correctOrientation: true, webUseInput: true });
      const blobs: Blob[] = [];
      for (const x of r.results.slice(0, 6)) if (x.webPath) blobs.push(await (await fetch(x.webPath)).blob());
      return blobs;
    } catch (e) {
      if (esCancelacion(e)) return [];
      throw new Error('No se pudo abrir la galería.', { cause: e });
    }
  }

  /** Comprime y sube; sin señal la deja guardada en el celular. Devuelve la ruta para el informe. */
  async subir(ordenId: string, foto: Blob): Promise<string> {
    const empresa = this.empresa.id();
    if (!empresa) throw new Error('Sin empresa');
    const blob = await comprimir(foto);
    const ruta = `${empresa}/${ordenId}/${crypto.randomUUID()}.jpg`;
    this.enlaces.update((m) => ({ ...m, [ruta]: URL.createObjectURL(blob) }));
    if (this.red.enLinea()) {
      try {
        const { error } = await (await this.supabase.cliente()).storage.from(BUCKET).upload(ruta, blob, { contentType: 'image/jpeg', upsert: false });
        if (!error) return ruta;
        if (navigator.onLine) throw new Error('No se pudo subir la foto.', { cause: error });
      } catch (e) {
        // Con señal fue un rechazo real; si no, se cortó la red: se guarda para después.
        if (navigator.onLine) throw e instanceof Error ? e : new Error('No se pudo subir la foto.');
      }
    }
    await guardarFoto({ ruta, ordenId, blob, contentType: 'image/jpeg' });
    return ruta;
  }

  /** Enlace para mostrar la foto: primero el blob local (si está pendiente), si no el enlace firmado. */
  url(ruta: string): string {
    const u = this.enlaces()[ruta];
    if (!u && !this.pedidos.has(ruta)) {
      this.pedidos.add(ruta);
      void this.resolver(ruta);
    }
    return u ?? '';
  }

  private async resolver(ruta: string): Promise<void> {
    const local = await leerFoto(ruta).catch(() => undefined);
    if (local) {
      this.enlaces.update((m) => ({ ...m, [ruta]: URL.createObjectURL(local.blob) }));
      return;
    }
    try {
      const { data } = await (await this.supabase.cliente()).storage.from(BUCKET).createSignedUrl(ruta, VIGENCIA_S);
      if (data?.signedUrl) {
        this.enlaces.update((m) => ({ ...m, [ruta]: data.signedUrl }));
        setTimeout(() => this.pedidos.delete(ruta), (VIGENCIA_S - 120) * 1000);
      } else {
        this.pedidos.delete(ruta);
      }
    } catch {
      this.pedidos.delete(ruta);
    }
  }

  /** Sube a Supabase las fotos que quedaron guardadas en el celular y limpia la bandeja. */
  private async vaciarPendientes(): Promise<void> {
    if (this.vaciando || !this.red.enLinea()) return;
    this.vaciando = true;
    try {
      const pendientes = await fotosPendientes().catch(() => [] as Awaited<ReturnType<typeof fotosPendientes>>);
      for (const f of pendientes) {
        try {
          const { error } = await (await this.supabase.cliente()).storage.from(BUCKET).upload(f.ruta, f.blob, { contentType: f.contentType, upsert: true });
          if (!error) await borrarFoto(f.ruta);
          else if (!navigator.onLine) break;
        } catch {
          if (!navigator.onLine) break;
        }
      }
    } finally {
      this.vaciando = false;
    }
  }
}

function esCancelacion(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /cancel/i.test(m);
}

/** Achica la foto en el celular (lado mayor 1600 px, JPEG 80 %). */
export async function comprimir(foto: Blob): Promise<Blob> {
  const img = await createImageBitmap(foto);
  const escala = Math.min(1, LADO_MAX / Math.max(img.width, img.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(img.width * escala);
  lienzo.height = Math.round(img.height * escala);
  lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  img.close();
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error('No se pudo leer la foto'))), 'image/jpeg', 0.8));
}
