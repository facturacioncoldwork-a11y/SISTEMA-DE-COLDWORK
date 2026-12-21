-- =====================================================================
-- Conexión de IA por empresa (para escanear placas y ordenar texto).
-- La clave de API se guarda CIFRADA por la API (AES-256-GCM, misma que SUNAT);
-- en la base solo queda el texto cifrado. Nunca se devuelve al navegador.
-- La conexión solo la cambian el dueño o un administrador; el escaneo lo usa el área técnica.
-- =====================================================================

create table public.ia_conexion (
  empresa_id      uuid primary key references public.empresas (id) on delete cascade,
  proveedor       text not null default 'gemini' check (proveedor in ('gemini')),
  modelo          text not null default '' check (length(modelo) <= 80),
  -- Clave de API cifrada por la API ("v1.<iv>.<tag>.<datos>").
  clave_cifrada   text not null check (length(clave_cifrada) <= 2000),
  actualizado_por uuid references auth.users (id) on delete set null,
  actualizado_en  timestamptz not null default now()
);
alter table public.ia_conexion enable row level security;
revoke all on public.ia_conexion from public, anon, authenticated;

-- Estado de la conexión, SIN la clave. Lo ve quien tiene el área técnica (el dueño incluido).
create or replace function public.ia_estado(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.ia_conexion;
begin
  if not public.fin_tiene_alguna(p_empresa, '{tecnica}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into c from public.ia_conexion where empresa_id = p_empresa;
  if not found then
    return jsonb_build_object('configurado', false);
  end if;
  return jsonb_build_object(
    'configurado', true,
    'proveedor', c.proveedor,
    'modelo', c.modelo,
    'actualizadoEn', c.actualizado_en
  );
end;
$$;

-- Clave CIFRADA para que la API la abra y llame al proveedor. Solo área técnica.
create or replace function public.ia_credenciales(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.ia_conexion;
begin
  if not public.fin_tiene_alguna(p_empresa, '{tecnica}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into c from public.ia_conexion where empresa_id = p_empresa;
  if not found then
    raise exception 'La empresa aún no conectó una IA (Configuración → Conexión con IA)' using errcode = 'P0002';
  end if;
  return jsonb_build_object('proveedor', c.proveedor, 'modelo', c.modelo, 'clave', c.clave_cifrada);
end;
$$;

-- Guarda / actualiza la conexión. Solo dueño o administrador.
create or replace function public.ia_guardar(p_empresa uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public._es_admin_empresa(p_empresa) then
    raise exception 'Solo el dueño o un administrador conectan la IA' using errcode = '42501';
  end if;
  insert into public.ia_conexion as c (empresa_id, proveedor, modelo, clave_cifrada, actualizado_por, actualizado_en)
  values (p_empresa, coalesce(p_datos ->> 'proveedor', 'gemini'), left(coalesce(p_datos ->> 'modelo', ''), 80),
          p_datos ->> 'clave', (select auth.uid()), now())
  on conflict (empresa_id) do update
    set proveedor = excluded.proveedor,
        modelo = excluded.modelo,
        clave_cifrada = excluded.clave_cifrada,
        actualizado_por = excluded.actualizado_por,
        actualizado_en = now();
end;
$$;

create or replace function public.ia_quitar(p_empresa uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public._es_admin_empresa(p_empresa) then
    raise exception 'Solo el dueño o un administrador desconectan la IA' using errcode = '42501';
  end if;
  delete from public.ia_conexion where empresa_id = p_empresa;
end;
$$;

revoke execute on function public.ia_estado(uuid), public.ia_credenciales(uuid),
  public.ia_guardar(uuid, jsonb), public.ia_quitar(uuid) from public, anon;
grant execute on function public.ia_estado(uuid), public.ia_credenciales(uuid),
  public.ia_guardar(uuid, jsonb), public.ia_quitar(uuid) to authenticated;
