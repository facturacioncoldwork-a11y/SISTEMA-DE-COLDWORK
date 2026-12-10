-- =====================================================================
-- COLDWORK ERP · Migración 0034 · Número de informe técnico por año
-- ---------------------------------------------------------------------
-- Cada orden de trabajo cerrada (firmada por el cliente) recibe su número
-- de informe del año: N.° 0016-2026. Sirve para saber cuántos informes de
-- servicio se hicieron en el año.
--
--  · Lo pone la base de datos al CERRAR, en la misma transacción que el
--    cierre: si el cierre falla, el número no se gasta. Sin huecos ni
--    repetidos aunque dos técnicos cierren a la vez.
--  · El año es el del cierre, hora de Lima. En enero vuelve a 0001.
--  · La empresa puede indicar el último informe que hizo FUERA del sistema
--    (en Word) este año, para seguir esa serie sin repetir números que el
--    cliente ya tiene. Ese número solo puede subir.
--  · Las órdenes cerradas antes de esta migración quedan sin número: sus
--    informes ya se entregaron con otra numeración.
-- Seguridad: cambiar la numeración solo el dueño o un administrador.
-- =====================================================================

alter table public.ope_ordenes
  add column informe_numero text check (informe_numero ~ '^[0-9]{4,}-[0-9]{4}$');
create unique index ope_ordenes_informe_numero_uk
  on public.ope_ordenes (empresa_id, informe_numero) where informe_numero is not null;

create or replace function public._ope_anio()
returns integer language sql stable set search_path = '' as $$
  select extract(year from public._ope_hoy())::integer;
$$;

/** 16 y 2026 → '0016-2026'. Desde 10000 no se corta: '10000-2026'. */
create or replace function public._ope_formato_informe(p_n integer, p_anio integer)
returns text language sql immutable set search_path = '' as $$
  select case when p_n < 10000 then lpad(p_n::text, 4, '0') else p_n::text end || '-' || p_anio;
$$;

-- Igual que en 0024 (20261128000001_operaciones.sql), más el número de informe al cerrar.
create or replace function public.ope_guardar_orden(p_empresa uuid, p_id uuid, p_datos jsonb, p_version integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actual public.ope_ordenes;
  v_cliente uuid := public._ope_uuid(p_datos ->> 'clienteId');
  v_equipo uuid := public._ope_uuid(p_datos ->> 'equipoId');
  v_exp uuid := public._ope_uuid(p_datos ->> 'expedienteId');
  v_estado text := coalesce(p_datos ->> 'estado', 'programada');
  v_informe jsonb := coalesce(p_datos -> 'informe', '{}'::jsonb);
  v_tecnicos uuid[];
  v_numero text;
  v_foto jsonb;
  v_anio integer;
  v_informe_numero text;
begin
  if not public.fin_tiene_alguna(p_empresa, '{tecnica,ventas}') then
    raise exception 'Solo el área técnica o Ventas pueden editar órdenes' using errcode = '42501';
  end if;
  if jsonb_typeof(v_informe) <> 'object' then raise exception 'Informe inválido' using errcode = '22023'; end if;
  if v_cliente is null or not public._ope_cliente_ok(p_empresa, v_cliente) then
    raise exception 'El cliente no pertenece a la empresa' using errcode = '42501';
  end if;
  if not exists (select 1 from public.ope_equipos q where q.id = v_equipo and q.empresa_id = p_empresa and q.cliente_id = v_cliente) then
    raise exception 'El equipo no es de ese cliente' using errcode = '22023';
  end if;
  if v_exp is not null and not exists (select 1 from public.ope_expedientes e where e.id = v_exp and e.empresa_id = p_empresa) then
    v_exp := null;
  end if;
  select coalesce(array_agg(t::uuid), '{}') into v_tecnicos
  from jsonb_array_elements_text(coalesce(p_datos -> 'tecnicos', '[]'::jsonb)) t;
  if exists (select 1 from unnest(v_tecnicos) t where not public._ope_miembro_ok(p_empresa, t)) then
    raise exception 'Un técnico no pertenece a la empresa' using errcode = '22023';
  end if;
  -- Firma: solo una imagen PNG pequeña. Fotos: solo rutas del bucket privado de ESTA empresa.
  if coalesce(v_informe ->> 'firmaCliente', '') <> ''
     and (left(v_informe ->> 'firmaCliente', 22) <> 'data:image/png;base64,' or length(v_informe ->> 'firmaCliente') > 300000) then
    raise exception 'Firma inválida' using errcode = '22023';
  end if;
  for v_foto in select * from jsonb_array_elements(coalesce(v_informe -> 'fotos', '[]'::jsonb)) loop
    if left(coalesce(v_foto ->> 'url', ''), 37) <> p_empresa::text || '/' then
      raise exception 'Foto inválida' using errcode = '22023';
    end if;
  end loop;
  if v_estado = 'cerrada' and (coalesce(v_informe ->> 'firmaCliente', '') = '' or public._ope_texto(v_informe ->> 'firmaNombre', 120) = '') then
    raise exception 'Para cerrar, el cliente debe firmar y escribir su nombre' using errcode = '22023';
  end if;

  select * into v_actual from public.ope_ordenes o where o.id = p_id for update;
  if found then
    if v_actual.empresa_id <> p_empresa then raise exception 'No encontrado' using errcode = 'P0002'; end if;
    if v_actual.estado = 'cerrada' then
      raise exception 'La orden ya está cerrada y firmada: no se puede cambiar' using errcode = '22023';
    end if;
    if v_actual.version <> p_version then
      raise exception 'Alguien más cambió esta orden. Recarga para ver los cambios.' using errcode = '40001';
    end if;
    -- Al cerrar: siguiente informe del año (después de todas las validaciones, para no gastar números).
    if v_estado = 'cerrada' then
      v_anio := public._ope_anio();
      v_informe_numero := public._ope_formato_informe(public._ope_siguiente(p_empresa, 'INF-' || v_anio), v_anio);
    end if;
    update public.ope_ordenes set
      cliente_id = v_cliente, equipo_id = v_equipo, expediente_id = v_exp,
      tipo = p_datos ->> 'tipo', prioridad = p_datos ->> 'prioridad', tecnicos = v_tecnicos,
      fecha = (p_datos ->> 'fecha')::date, hora = (p_datos ->> 'hora')::time,
      descripcion = public._ope_texto(p_datos ->> 'descripcion', 1000), estado = v_estado, informe = v_informe,
      cerrada_en = case when v_estado = 'cerrada' then now() else null end,
      informe_numero = v_informe_numero,
      version = version + 1, actualizado_en = now()
    where id = p_id;
    return jsonb_build_object('numero', v_actual.numero, 'version', v_actual.version + 1, 'informeNumero', v_informe_numero);
  end if;

  v_numero := 'OT-' || lpad(public._ope_siguiente(p_empresa, 'OT')::text, 6, '0');
  insert into public.ope_ordenes
    (id, empresa_id, numero, cliente_id, equipo_id, expediente_id, tipo, prioridad, tecnicos, fecha, hora, descripcion, estado, informe, creado_por)
  values
    (p_id, p_empresa, v_numero, v_cliente, v_equipo, v_exp, p_datos ->> 'tipo', p_datos ->> 'prioridad', v_tecnicos,
     (p_datos ->> 'fecha')::date, (p_datos ->> 'hora')::time, public._ope_texto(p_datos ->> 'descripcion', 1000),
     'programada', v_informe, (select auth.uid()));
  return jsonb_build_object('numero', v_numero, 'version', 1, 'informeNumero', null);
end;
$$;

/** Numeración del año en curso: último número usado (en el sistema o fuera) y el que sigue. */
create or replace function public.ope_numeracion_informes(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_anio integer := public._ope_anio();
  v_ultimo integer;
begin
  if not public.es_miembro(p_empresa) then raise exception 'Sin acceso' using errcode = '42501'; end if;
  select c.ultimo into v_ultimo from public.ope_correlativos c where c.empresa_id = p_empresa and c.clave = 'INF-' || v_anio;
  v_ultimo := coalesce(v_ultimo, 0);
  return jsonb_build_object(
    'anio', v_anio,
    'ultimo', v_ultimo,
    'siguiente', public._ope_formato_informe(v_ultimo + 1, v_anio),
    'enSistema', (select count(*) from public.ope_ordenes o
                  where o.empresa_id = p_empresa and o.informe_numero like '%-' || v_anio));
end;
$$;

/**
 * Último informe emitido FUERA del sistema este año (por ejemplo, 15 si el último en Word fue el
 * 0015-2026): el siguiente que cierre el sistema será el 0016. Solo sube, para no repetir números.
 */
create or replace function public.ope_fijar_ultimo_informe(p_empresa uuid, p_ultimo integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_anio integer := public._ope_anio();
  v_clave text := 'INF-' || v_anio;
  v_actual integer;
begin
  if not public._es_admin_empresa(p_empresa) then
    raise exception 'Solo el dueño o un administrador cambian la numeración de informes' using errcode = '42501';
  end if;
  if p_ultimo is null or p_ultimo < 0 or p_ultimo > 99999 then
    raise exception 'Escribe un número entre 0 y 99999' using errcode = '22023';
  end if;
  select c.ultimo into v_actual from public.ope_correlativos c
  where c.empresa_id = p_empresa and c.clave = v_clave for update;
  if coalesce(v_actual, 0) > p_ultimo then
    raise exception 'Ya hay informes hasta el N.° %: el número solo puede subir',
      public._ope_formato_informe(v_actual, v_anio) using errcode = '22023';
  end if;
  insert into public.ope_correlativos as c (empresa_id, clave, ultimo) values (p_empresa, v_clave, p_ultimo)
  on conflict (empresa_id, clave) do update set ultimo = excluded.ultimo;
  return public.ope_numeracion_informes(p_empresa);
end;
$$;

revoke all on function public._ope_anio(), public._ope_formato_informe(integer, integer),
  public.ope_numeracion_informes(uuid), public.ope_fijar_ultimo_informe(uuid, integer) from public, anon;
grant execute on function public.ope_numeracion_informes(uuid), public.ope_fijar_ultimo_informe(uuid, integer) to authenticated;
