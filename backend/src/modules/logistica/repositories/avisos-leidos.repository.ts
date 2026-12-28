import { Injectable } from '@nestjs/common';
import { datosOError } from '../../../common/index.js';
import { SupabaseService } from '../../../database/supabase/supabase.service.js';

/** Solo se devuelven los más recientes: los avisos viejos ya no aparecen en la campana. */
const MAXIMO = 1000;

/** Acceso a datos de `avisos_leidos` (RLS: cada quien solo ve y cambia lo suyo). */
@Injectable()
export class AvisosLeidosRepository {
  constructor(private readonly supabase: SupabaseService) {}

  async listar(
    token: string,
    empresaId: string,
    usuarioId: string,
  ): Promise<string[]> {
    const r = await this.supabase
      .paraUsuario(token)
      .from('avisos_leidos')
      .select('aviso')
      .eq('empresa_id', empresaId)
      .eq('usuario_id', usuarioId)
      .order('leido_en', { ascending: false })
      .limit(MAXIMO);
    const filas = (datosOError(r) as { aviso: string }[] | null) ?? [];
    return filas.map((f) => f.aviso);
  }

  async marcar(
    token: string,
    empresaId: string,
    usuarioId: string,
    avisos: string[],
  ): Promise<void> {
    const r = await this.supabase
      .paraUsuario(token)
      .from('avisos_leidos')
      .upsert(
        avisos.map((aviso) => ({
          empresa_id: empresaId,
          usuario_id: usuarioId,
          aviso,
        })),
        { onConflict: 'empresa_id,usuario_id,aviso', ignoreDuplicates: true },
      );
    datosOError(r);
  }

  async desmarcar(
    token: string,
    empresaId: string,
    usuarioId: string,
    avisos: string[],
  ): Promise<void> {
    const r = await this.supabase
      .paraUsuario(token)
      .from('avisos_leidos')
      .delete()
      .eq('empresa_id', empresaId)
      .eq('usuario_id', usuarioId)
      .in('aviso', avisos);
    datosOError(r);
  }
}
