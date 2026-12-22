-- =====================================================================
-- COLDWORK ERP · Asistencia: quién marca y quién trabaja en campo
-- ---------------------------------------------------------------------
-- Dos datos nuevos por persona en la empresa (public.miembros):
--  · marca_asistencia: la persona marca asistencia (planilla). Un tercero
--    (p. ej. el contador por honorarios) va en false: no marca ni aparece
--    en Asistencia.
--  · trabajo_campo: trabaja en campo / viaja. Permite marcar desde la obra
--    y registrar comisiones. Ya NO depende del área técnica, así un ingeniero
--    que viaja también lo tiene.
-- Se exponen en empresa_directorio (lo lee Asistencia) y en equipo_empresa
-- (lo edita el dueño en "Equipo y accesos").
-- =====================================================================

alter table public.miembros
  add column if not exists marca_asistencia boolean not null default true,
  add column if not exists trabajo_campo boolean not null default false;

comment on column public.miembros.marca_asistencia is
  'La persona marca asistencia (planilla). Un tercero (p. ej. contador por honorarios) va en false: no marca ni aparece en Asistencia.';
comment on column public.miembros.trabajo_campo is
  'La persona trabaja en campo / viaja: puede marcar desde la obra y registrar comisiones. No depende del área.';

-- Mantener el comportamiento actual: quien ya está en el área técnica trabaja en campo.
update public.miembros set trabajo_campo = true where 'tecnica' = any (areas);

-- ── Directorio (lo ve todo miembro activo): agrega los dos datos ─────
drop function if exists public.empresa_directorio(uuid);
create function public.empresa_directorio(p_empresa uuid)
  returns table(usuario_id uuid, nombre text, rol rol_empresa, areas area_empresa[],
                activo boolean, marca_asistencia boolean, trabajo_campo boolean)
  language sql stable security definer set search_path to ''
as $function$
  select m.usuario_id, coalesce(nullif(trim(p.nombre), ''), 'Sin nombre'), m.rol, m.areas,
         m.activo, m.marca_asistencia, m.trabajo_campo
  from public.miembros m
  left join public.perfiles p on p.id = m.usuario_id
  where m.empresa_id = p_empresa
    and exists (select 1 from public.miembros yo
                where yo.empresa_id = p_empresa and yo.usuario_id = (select auth.uid()) and yo.activo)
  order by 2;
$function$;
revoke execute on function public.empresa_directorio(uuid) from public, anon;
grant execute on function public.empresa_directorio(uuid) to authenticated;

-- ── Equipo (solo el dueño): agrega los dos datos para poder editarlos ─
drop function if exists public.equipo_empresa(uuid);
create function public.equipo_empresa(p_empresa uuid)
  returns table(usuario_id uuid, nombre text, correo text, rol rol_empresa, areas area_empresa[],
                activo boolean, marca_asistencia boolean, trabajo_campo boolean, creado_en timestamptz)
  language sql stable security definer set search_path to ''
as $function$
  select m.usuario_id, coalesce(p.nombre, ''), u.email::text, m.rol, m.areas,
         m.activo, m.marca_asistencia, m.trabajo_campo, m.creado_en
  from public.miembros m
  join auth.users u on u.id = m.usuario_id
  left join public.perfiles p on p.id = m.usuario_id
  where m.empresa_id = p_empresa
    and public.tiene_rol(p_empresa, array['dueno']::public.rol_empresa[])
  order by (m.rol = 'dueno') desc, m.creado_en;
$function$;
revoke execute on function public.equipo_empresa(uuid) from public, anon;
grant execute on function public.equipo_empresa(uuid) to authenticated;
