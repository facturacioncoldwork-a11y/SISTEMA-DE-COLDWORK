import { Injectable } from '@angular/core';
import { GoTrueClient } from '@supabase/auth-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getConfig } from '../config/runtime-config';

/**
 * Supabase en el celular:
 *  - `auth`: inicio de sesión (la sesión queda guardada en el celular y se renueva sola).
 *  - `cliente()`: fotos privadas de los informes; se descarga recién la primera vez que se usa.
 * Los datos del negocio NO se leen de aquí: van siempre por la API NestJS.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly auth: GoTrueClient;
  private readonly url: string;
  private readonly key: string;
  private completo: Promise<SupabaseClient> | null = null;

  constructor() {
    const { supabaseUrl, supabaseKey } = getConfig();
    this.url = supabaseUrl.replace(/\/$/, '');
    this.key = supabaseKey;
    this.auth = new GoTrueClient({
      url: `${this.url}/auth/v1`,
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
      storageKey: 'coldwork-tecnicos-auth',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    });
  }

  cliente(): Promise<SupabaseClient> {
    this.completo ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(this.url, this.key, {
        accessToken: async () => (await this.auth.getSession()).data.session?.access_token ?? null,
      }),
    );
    return this.completo;
  }
}
