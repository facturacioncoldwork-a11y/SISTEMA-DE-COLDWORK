-- =====================================================================
-- COLDWORK ERP · Endurecer seguridad (hallazgos de la auditoría)
-- ---------------------------------------------------------------------
-- No cambia ninguna función de negocio: solo cierra puertas de más.
--  1) El trigger de "actualizado_en" fija su search_path (lint 0011).
--  2) Nadie puede ejecutar por la API funciones que no son para llamarse:
--     - crear_perfil_usuario(): es SOLO un trigger al registrarse un usuario.
--     - _es_admin_empresa(): la usan políticas de storage y otras funciones;
--       necesita sesión (authenticated), nunca el rol anónimo.
-- El trigger sigue funcionando: quitar EXECUTE no afecta a los triggers,
-- solo impide llamarlas directamente desde /rest/v1/rpc.
-- =====================================================================

-- 1) search_path fijo (now() vive en pg_catalog, siempre disponible)
create or replace function public.tocar_actualizado()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.actualizado_en := now();
  return new;
end $$;

-- 2) Cerrar ejecución directa por la API
revoke execute on function public.crear_perfil_usuario() from public, anon, authenticated;

revoke execute on function public._es_admin_empresa(uuid) from public, anon;
grant execute on function public._es_admin_empresa(uuid) to authenticated;
