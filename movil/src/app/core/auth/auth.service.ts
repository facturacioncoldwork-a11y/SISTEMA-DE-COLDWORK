import { computed, inject, Injectable, signal } from '@angular/core';
import type { Session, User } from '@supabase/supabase-js';
import { SupabaseService } from '../supabase/supabase.service';

/**
 * Sesión del técnico (Supabase Auth): la MISMA cuenta que usa en la web.
 * Solo correo y contraseña (el inicio con Google dentro del APK necesita configuración nativa aparte).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);

  /** undefined = todavía no sabemos; null = sin sesión. */
  readonly session = signal<Session | null | undefined>(undefined);
  readonly usuario = computed(() => this.session()?.user ?? null);
  readonly logueado = computed(() => !!this.session());
  readonly nombre = computed(() => nombreDeUsuario(this.usuario()));

  private readonly listo: Promise<void>;

  constructor() {
    this.listo = this.supabase.auth.getSession().then(({ data }) => this.session.set(data.session));
    this.supabase.auth.onAuthStateChange((_evento, session) => this.session.set(session));
  }

  /** Espera a saber si hay sesión (lo usan los guards). */
  esperar(): Promise<void> {
    return this.listo;
  }

  async entrar(correo: string, clave: string): Promise<string | null> {
    const { error } = await this.supabase.auth.signInWithPassword({ email: correo.trim(), password: clave });
    return error ? traducirError(error.message) : null;
  }


  async salir(): Promise<void> {
    // Fotos que quedaron sin subir en este celular se borran al cerrar sesión.
    try {
      indexedDB.deleteDatabase('coldwork-fotos');
    } catch {
      // IndexedDB puede no estar disponible; no pasa nada.
    }
    await this.supabase.auth.signOut({ scope: 'local' });
  }
}

export function traducirError(msg: string): string {
  if (/invalid login credentials/i.test(msg)) return 'Correo o contraseña incorrectos.';
  if (/email not confirmed/i.test(msg)) return 'Confirma tu correo antes de entrar (revisa tu bandeja y spam).';
  if (/rate limit|too many/i.test(msg)) return 'Demasiados intentos. Espera unos minutos y vuelve a intentar.';
  if (/invalid.*email|email.*invalid/i.test(msg)) return 'El correo no es válido.';
  if (/fetch|network|load failed/i.test(msg)) return 'Sin conexión. Revisa tus datos móviles o el Wi-Fi.';
  return msg;
}

/** Nombre: el que escribió al registrarse o el que trae Google. */
export function nombreDeUsuario(u: Pick<User, 'user_metadata'> | null | undefined): string {
  const m = (u?.user_metadata ?? {}) as Record<string, unknown>;
  for (const k of ['nombre', 'full_name', 'name']) {
    const v = m[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}
