-- =====================================================================
-- COLDWORK ERP · Migración 0025 · Logo de la empresa
-- ---------------------------------------------------------------------
-- El dueño o un administrador sube el logo en Sistema → Configuración y la
-- app lo usa en el menú y en todos los PDF (cotizaciones, órdenes de compra,
-- informes, guías). Se guarda en un bucket PRIVADO (carpeta = empresa): lo
-- ven solo los miembros de esa empresa, con enlaces firmados.
-- =====================================================================

alter table public.empresa_config
  add column logo text check (logo is null or length(logo) <= 200);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('empresa-logos', 'empresa-logos', false, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create or replace function public._es_admin_empresa(p_empresa uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.miembros m where m.empresa_id = p_empresa and m.usuario_id = (select auth.uid())
                 and m.activo and m.rol in ('dueno', 'admin'));
$$;
grant execute on function public._es_admin_empresa(uuid) to authenticated;

create policy empresa_logos_ver on storage.objects for select to authenticated
  using (bucket_id = 'empresa-logos' and public.es_miembro(public._ope_carpeta_empresa(name)));
create policy empresa_logos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'empresa-logos' and public._es_admin_empresa(public._ope_carpeta_empresa(name)));

/** Fija (o quita, con null) el logo. Solo una ruta del bucket de ESTA empresa. */
create or replace function public.empresa_guardar_logo(p_empresa uuid, p_ruta text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public._es_admin_empresa(p_empresa) then
    raise exception 'Solo el dueño o un administrador cambian el logo' using errcode = '42501';
  end if;
  if p_ruta is not null and (left(p_ruta, 37) <> p_empresa::text || '/' or p_ruta !~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]{1,120}$') then
    raise exception 'Logo inválido' using errcode = '22023';
  end if;
  insert into public.empresa_config as c (empresa_id, logo, actualizado_por, actualizado_en)
  values (p_empresa, p_ruta, (select auth.uid()), now())
  on conflict (empresa_id) do update set logo = excluded.logo, actualizado_por = excluded.actualizado_por, actualizado_en = now();
end;
$$;
revoke all on function public.empresa_guardar_logo(uuid, text) from public, anon, authenticated;
grant execute on function public.empresa_guardar_logo(uuid, text) to authenticated;
