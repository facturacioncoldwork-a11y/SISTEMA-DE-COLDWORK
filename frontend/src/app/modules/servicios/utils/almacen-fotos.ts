/**
 * Bandeja de fotos/anexos en IndexedDB: cuando el tecnico toma o adjunta un archivo SIN conexion,
 * se guarda aqui el blob (con la misma "ruta" que ya quedo en el informe) hasta que vuelva la senal
 * y se pueda subir a Supabase Storage. localStorage no sirve para blobs; por eso solo estos usan IndexedDB.
 */
const DB = 'coldwork-fotos';
const TIENDA = 'pendientes';

export interface FotoPendiente {
  /** Clave: la misma ruta que se guarda en el informe (ej. "<empresa>/<orden>/<uuid>.jpg"). */
  ruta: string;
  ordenId: string;
  blob: Blob;
  contentType: string;
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TIENDA)) db.createObjectStore(TIENDA, { keyPath: 'ruta' });
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => mal(req.error);
  });
}

function pedir<T>(modo: IDBTransactionMode, f: (t: IDBObjectStore) => IDBRequest): Promise<T> {
  return abrir().then(
    (db) =>
      new Promise<T>((ok, mal) => {
        const tx = db.transaction(TIENDA, modo);
        const req = f(tx.objectStore(TIENDA));
        req.onsuccess = () => ok(req.result as T);
        req.onerror = () => mal(req.error);
        tx.oncomplete = () => db.close();
      }),
  );
}

export function guardarFoto(r: FotoPendiente): Promise<unknown> {
  return pedir('readwrite', (t) => t.put(r));
}

export function leerFoto(ruta: string): Promise<FotoPendiente | undefined> {
  return pedir<FotoPendiente | undefined>('readonly', (t) => t.get(ruta));
}

export function fotosPendientes(): Promise<FotoPendiente[]> {
  return pedir<FotoPendiente[]>('readonly', (t) => t.getAll());
}

export function borrarFoto(ruta: string): Promise<unknown> {
  return pedir('readwrite', (t) => t.delete(ruta));
}

export function limpiarFotos(): Promise<unknown> {
  return pedir('readwrite', (t) => t.clear());
}
