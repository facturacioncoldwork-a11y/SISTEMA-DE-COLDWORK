-- =====================================================================
-- COLDWORK ERP · Asistencia · Comisión de servicio / trabajo fuera de oficina
-- ---------------------------------------------------------------------
-- Para el técnico que trabaja en planta o viaja a otra ciudad varios días:
-- NO es falta ni ausencia, son días TRABAJADOS fuera de la oficina. El dueño
-- o el área de Personal los registra por rango de fechas; en el informe y el
-- registro cuentan como día trabajado y no bajan la puntualidad.
--
-- Seguridad: igual que el resto de asistencia — se escribe solo por funciones
-- que validan, cada quien ve lo suyo y el gestor ve a todos (RLS).
-- =====================================================================

create table public.asistencia_comisiones (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas (id) on delete cascade,
  usuario_id     uuid not null references auth.users (id) on delete restrict,
  fecha          date not null,
  destino        text check (destino is null or length(destino) <= 120),
  registrado_por uuid not null references auth.users (id),
  creado_en      timestamptz not null default now(),
  unique (empresa_id, usuario_id, fecha)
);
create index asistencia_comisiones_empresa_fecha on public.asistencia_comisiones (empresa_id, fecha desc);

/** Registra una comisión por rango de días (máx. 3 meses). Gestor: dueño, admin o Personal. */
create or replace function public.asis_registrar_comision(
  p_empresa uuid, p_usuario uuid, p_desde date, p_hasta date, p_destino text
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_destino text := nullif(left(trim(coalesce(p_destino, '')), 120), '');
  v_dia date := p_desde;
  v_n integer := 0;
begin
  if not public.asis_es_gestor(p_empresa) then
    raise exception 'Solo el dueño o el área de Personal registran comisiones' using errcode = '42501';
  end if;
  if not public.asis_es_miembro(p_empresa, p_usuario) then
    raise exception 'Esa persona no pertenece a la empresa.';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'El rango de fechas no es válido.';
  end if;
  if p_hasta - p_desde > 92 then
    raise exception 'La comisión no puede pasar de 3 meses de una vez.';
  end if;
  while v_dia <= p_hasta loop
    insert into public.asistencia_comisiones (empresa_id, usuario_id, fecha, destino, registrado_por)
    values (p_empresa, p_usuario, v_dia, v_destino, (select auth.uid()))
    on conflict (empresa_id, usuario_id, fecha) do update set destino = excluded.destino;
    v_n := v_n + 1;
    v_dia := v_dia + 1;
  end loop;
  return v_n;
end;
$$;

/** Quita la comisión de un día. */
create or replace function public.asis_quitar_comision(p_empresa uuid, p_usuario uuid, p_fecha date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.asis_es_gestor(p_empresa) then
    raise exception 'Solo el dueño o el área de Personal quitan comisiones' using errcode = '42501';
  end if;
  delete from public.asistencia_comisiones
  where empresa_id = p_empresa and usuario_id = p_usuario and fecha = p_fecha;
end;
$$;

-- ---------- Seguridad por filas y permisos ----------
alter table public.asistencia_comisiones enable row level security;
create policy asistencia_comisiones_ver on public.asistencia_comisiones for select to authenticated
  using (usuario_id = (select auth.uid()) or public.asis_es_gestor(empresa_id));

revoke all on public.asistencia_comisiones from public, anon, authenticated;
grant select on public.asistencia_comisiones to authenticated;

revoke execute on function
  public.asis_registrar_comision(uuid, uuid, date, date, text), public.asis_quitar_comision(uuid, uuid, date)
  from public, anon;
grant execute on function
  public.asis_registrar_comision(uuid, uuid, date, date, text), public.asis_quitar_comision(uuid, uuid, date)
  to authenticated;
