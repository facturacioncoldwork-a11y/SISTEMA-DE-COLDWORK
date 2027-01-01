import { Injectable, signal } from '@angular/core';

/** Evento del navegador (Chrome/Edge/Android) que permite ofrecer instalar la app. */
interface EventoInstalacion extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** ¿La app ya se está usando instalada (pantalla completa, sin barra del navegador)? */
function esInstalada(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const iosStandalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
  return standalone || iosStandalone;
}

/** ¿Es un iPhone/iPad? (Safari no dispara el evento de instalación; se instala desde Compartir.) */
function esIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/**
 * Permite instalar la app (PWA) desde dentro, sin cerrar sesión. Guarda el evento del navegador y
 * expone si se puede ofrecer. Desaparece cuando ya se usa instalada. En iPhone no hay evento: se
 * muestran las instrucciones (Compartir -> Agregar a inicio).
 */
@Injectable({ providedIn: 'root' })
export class InstalacionService {
  private evento: EventoInstalacion | null = null;

  /** Ya se está usando en modo instalado. */
  readonly instalada = signal(esInstalada());
  /** Hay evento del navegador para instalar con un toque. */
  readonly conEvento = signal(false);
  /** Es iPhone/iPad (instalación manual desde Compartir). */
  readonly esIphone = signal(esIos());

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.evento = e as EventoInstalacion;
      this.conEvento.set(true);
    });
    window.addEventListener('appinstalled', () => {
      this.evento = null;
      this.conEvento.set(false);
      this.instalada.set(true);
    });
    window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', (ev) => {
      this.instalada.set(ev.matches || esInstalada());
      if (ev.matches) this.conEvento.set(false);
    });
  }

  /** ¿Conviene ofrecer instalar? (no si ya está instalada). */
  sePuedeOfrecer(): boolean {
    return !this.instalada() && (this.conEvento() || this.esIphone());
  }

  /** Lanza el instalador del navegador. Devuelve true si el navegador mostró el diálogo. */
  async instalar(): Promise<boolean> {
    const e = this.evento;
    if (!e) return false;
    this.evento = null;
    this.conEvento.set(false);
    try {
      await e.prompt();
      await e.userChoice;
    } catch {
      /* el usuario pudo cancelar */
    }
    return true;
  }
}
