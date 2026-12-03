import { inject, Injectable } from '@angular/core';
import { Geolocation } from '@capacitor/geolocation';
import { ApiService } from '../../../core/api/api.service';

export interface HorarioApi {
  entrada: string;
  salida: string;
  metodos: string[];
  oficinaLat: number | null;
  oficinaLng: number | null;
  radioOficina: number;
}

export interface Marca {
  id: string;
  trabajadorId: string;
  fecha: string;
  entrada?: string;
  salida?: string;
  lugar: string;
  lugarSalida?: string;
  pendiente: boolean;
}

export interface ResultadoMarca {
  accion: 'entrada' | 'salida';
  hora: string;
  lugar?: string;
  pendiente?: boolean;
}

/** Asistencia propia (/api/v1/asistencia). La hora la pone SIEMPRE el servidor. */
@Injectable({ providedIn: 'root' })
export class AsistenciaApi {
  private readonly api = inject(ApiService);

  horario() {
    return this.api.get<HorarioApi>('/asistencia/horario');
  }
  /** Cada uno ve solo las suyas (salvo el área Personal). */
  marcas(desde: string, hasta: string) {
    return this.api.get<{ marcas: Marca[] }>(`/asistencia/marcas?desde=${desde}&hasta=${hasta}`);
  }
  marcar(datos: { metodo: 'gps'; lat: number; lng: number } | { metodo: 'codigo'; codigo: string }) {
    return this.api.post<ResultadoMarca>('/asistencia/marcar', datos);
  }

  /** Ubicación actual (pide permiso la primera vez). La distancia a la oficina la valida el servidor. */
  async ubicacion(): Promise<{ lat: number; lng: number; precision: number }> {
    try {
      const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 });
      return { lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) };
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      if (/denied|permission/i.test(m)) throw new Error('Sin permiso de ubicación. Actívalo en Ajustes → Apps → COLDWORK Técnicos → Permisos.', { cause: e });
      if (/disabled|location services|not enabled/i.test(m)) throw new Error('Activa la ubicación (GPS) del celular.', { cause: e });
      throw new Error('No se pudo obtener tu ubicación. Sal a un lugar abierto e intenta de nuevo.', { cause: e });
    }
  }
}
