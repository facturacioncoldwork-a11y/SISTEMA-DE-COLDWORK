-- =====================================================================
-- COLDWORK ERP · Migración 0027 · Transferencias con aprobación por firmas
-- ---------------------------------------------------------------------
-- Como en la banca empresarial: quien prepara el pago lo SOLICITA y los
-- firmantes (dueño y administradores) lo AUTORIZAN. Con las firmas
-- completas se ejecuta en el banco y se registra aquí con su número de
-- operación: el movimiento de Caja y su asiento se generan solos.
--
--  · Tipos: propias (entre cuentas de la empresa), terceros (mismo banco),
--    interbancarias (CCI) y al exterior.
--  · Pago de una factura de compra: baja la cuenta por pagar (4212).
--  · Otro concepto: egreso contra la cuenta contable que se indique.
--  · Comisión del banco: egreso aparte contra 6391 Gastos bancarios.
--  · Firmas requeridas: 1, o 2 desde el monto que fije la empresa
--    (Sistema → Configuración). Nadie firma dos veces la misma solicitud.
--  · Destinatarios frecuentes: cuentas de proveedores guardadas por empresa
--    (nunca en el código).
-- Seguridad: lectura solo Finanzas; escritura solo por funciones.
-- =====================================================================

alter table public.empresa_config
  add column trf_firmas integer not null default 1 check (trf_firmas between 1 and 2),
  add column trf_monto_dos_firmas numeric(14, 2) not null default 0 check (trf_monto_dos_firmas >= 0);

create table public.fin_destinatarios (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas (id) on delete cascade,
  tercero_id      uuid references public.terceros (id) on delete set null,
  nombre          text not null check (length(nombre) between 2 and 150),
  documento       text not null default '' check (length(documento) <= 15),
  banco           text not null check (length(banco) between 2 and 60),
  numero          text not null default '' check (numero = '' or numero ~ '^[0-9][0-9 -]{4,30}[0-9]$'),
  cci             text not null default '' check (cci = '' or public._cci_valido(cci)),
  swift           text not null default '' check (swift = '' or swift ~ '^[A-Z0-9]{8,11}$'),
  moneda          text not null check (moneda in ('PEN', 'USD')),
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  check (numero <> '' or cci <> '')
);
create index fin_destinatarios_empresa_idx on public.fin_destinatarios (empresa_id, nombre);

create table public.fin_transferencias (
  id                   uuid primary key default gen_random_uuid(),
  empresa_id           uuid not null references public.empresas (id) on delete cascade,
  numero               integer not null,
  tipo                 text not null check (tipo in ('propia', 'terceros', 'interbancaria', 'exterior')),
  cuenta_origen_id     uuid not null references public.fin_cuentas (id) on delete restrict,
  cuenta_destino_id    uuid references public.fin_cuentas (id) on delete restrict,
  destinatario         jsonb not null default '{}'::jsonb check (jsonb_typeof(destinatario) = 'object'),
  moneda               text not null check (moneda in ('PEN', 'USD')),
  monto                numeric(14, 2) not null check (monto > 0),
  comision             numeric(14, 2) not null default 0 check (comision >= 0),
  comprobante_id       uuid references public.fin_comprobantes (id) on delete restrict,
  contrapartida        text check (contrapartida is null or contrapartida ~ '^\d{3,8}$'),
  concepto             text not null check (length(concepto) between 3 and 200),
  firmas_requeridas    integer not null check (firmas_requeridas between 1 and 2),
  firmas               jsonb not null default '[]'::jsonb check (jsonb_typeof(firmas) = 'array'),
  estado               text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'ejecutada', 'rechazada')),
  motivo_rechazo       text not null default '' check (length(motivo_rechazo) <= 300),
  referencia_banco     text not null default '' check (length(referencia_banco) <= 40),
  fecha_ejecucion      date,
  tipo_cambio          numeric(10, 3) check (tipo_cambio is null or tipo_cambio > 0),
  movimiento_id        uuid references public.fin_movimientos (id) on delete set null,
  movimiento_comision_id uuid references public.fin_movimientos (id) on delete set null,
  solicitado_por       uuid references auth.users (id) on delete set null,
  solicitado_nombre    text not null default '',
  creado_en            timestamptz not null default now(),
  unique (empresa_id, numero),
  check ((tipo = 'propia') = (cuenta_destino_id is not null))
);
create index fin_transferencias_empresa_idx on public.fin_transferencias (empresa_id, estado, creado_en desc);

alter table public.fin_destinatarios enable row level security;
alter table public.fin_transferencias enable row level security;
create policy fin_destinatarios_ver on public.fin_destinatarios for select to authenticated
  using (public.fin_tiene_alguna(empresa_id, '{finanzas}'));
create policy fin_transferencias_ver on public.fin_transferencias for select to authenticated
  using (public.fin_tiene_alguna(empresa_id, '{finanzas}'));
revoke all on public.fin_destinatarios, public.fin_transferencias from public, anon, authenticated;
grant select on public.fin_destinatarios, public.fin_transferencias to authenticated;

/** ¿Puede firmar? Dueño o administrador activo. */
create or replace function public._trf_firmante(p_empresa uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public._es_admin_empresa(p_empresa);
$$;

create or replace function public.fin_guardar_destinatario(p_empresa uuid, p_id uuid, p_datos jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_tercero uuid := nullif(p_datos ->> 'terceroId', '')::uuid;
begin
  if not public.fin_tiene_alguna(p_empresa, '{finanzas}') then
    raise exception 'Solo Finanzas guarda destinatarios' using errcode = '42501';
  end if;
  if v_tercero is not null and not exists (select 1 from public.terceros t where t.id = v_tercero and t.empresa_id = p_empresa) then
    raise exception 'El proveedor no es de la empresa' using errcode = '42501';
  end if;
  if exists (select 1 from public.fin_destinatarios d where d.id = v_id and d.empresa_id <> p_empresa) then
    raise exception 'No encontrado' using errcode = 'P0002';
  end if;
  insert into public.fin_destinatarios (id, empresa_id, tercero_id, nombre, documento, banco, numero, cci, swift, moneda, activo)
  values (v_id, p_empresa, v_tercero, left(trim(p_datos ->> 'nombre'), 150), left(trim(coalesce(p_datos ->> 'documento', '')), 15),
          left(trim(p_datos ->> 'banco'), 60), trim(coalesce(p_datos ->> 'numero', '')), trim(coalesce(p_datos ->> 'cci', '')),
          upper(trim(coalesce(p_datos ->> 'swift', ''))), p_datos ->> 'moneda', coalesce((p_datos ->> 'activo')::boolean, true))
  on conflict (id) do update set tercero_id = excluded.tercero_id, nombre = excluded.nombre, documento = excluded.documento,
    banco = excluded.banco, numero = excluded.numero, cci = excluded.cci, swift = excluded.swift, moneda = excluded.moneda,
    activo = excluded.activo;
  return v_id;
end;
$$;

-- =====================================================================
-- Solicitar
-- =====================================================================
create or replace function public.fin_solicitar_transferencia(p_empresa uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tipo text := p_datos ->> 'tipo';
  v_origen public.fin_cuentas;
  v_dest public.fin_cuentas;
  v_comp public.fin_comprobantes;
  v_monto numeric := round(coalesce((p_datos ->> 'monto')::numeric, 0), 2);
  v_comision numeric := round(coalesce((p_datos ->> 'comision')::numeric, 0), 2);
  v_destinatario jsonb := '{}'::jsonb;
  v_contra text := nullif(trim(coalesce(p_datos ->> 'contrapartida', '')), '');
  v_cfg public.empresa_config;
  v_firmas integer;
  v_numero integer;
  v_id uuid;
  v_nombre text := public._conta_nombre();
  v_firmas_json jsonb := '[]'::jsonb;
begin
  if not public.fin_tiene_alguna(p_empresa, '{finanzas}') then
    raise exception 'Solo Finanzas solicita transferencias' using errcode = '42501';
  end if;
  if v_tipo not in ('propia', 'terceros', 'interbancaria', 'exterior') then raise exception 'Tipo inválido' using errcode = '22023'; end if;
  if v_monto <= 0 then raise exception 'Indica el importe' using errcode = '22023'; end if;
  if length(trim(coalesce(p_datos ->> 'concepto', ''))) < 3 then raise exception 'Escribe el concepto' using errcode = '22023'; end if;
  select * into v_origen from public.fin_cuentas c where c.id = (p_datos ->> 'cuentaOrigenId')::uuid and c.empresa_id = p_empresa and c.activa;
  if not found then raise exception 'Elige la cuenta de cargo' using errcode = '22023'; end if;
  if v_origen.tipo = 'detracciones' then raise exception 'La cuenta de detracciones no hace transferencias' using errcode = '22023'; end if;

  if v_tipo = 'propia' then
    select * into v_dest from public.fin_cuentas c where c.id = (p_datos ->> 'cuentaDestinoId')::uuid and c.empresa_id = p_empresa and c.activa;
    if not found or v_dest.id = v_origen.id then raise exception 'Elige otra cuenta propia de abono' using errcode = '22023'; end if;
    if v_dest.moneda <> v_origen.moneda then raise exception 'Las dos cuentas deben ser de la misma moneda' using errcode = '22023'; end if;
    v_contra := null;
  else
    -- Destino: copia del destinatario (queda fija aunque luego se edite el frecuente)
    v_destinatario := jsonb_build_object(
      'nombre', left(trim(coalesce(p_datos #>> '{destinatario,nombre}', '')), 150),
      'documento', left(trim(coalesce(p_datos #>> '{destinatario,documento}', '')), 15),
      'banco', left(trim(coalesce(p_datos #>> '{destinatario,banco}', '')), 60),
      'numero', trim(coalesce(p_datos #>> '{destinatario,numero}', '')),
      'cci', trim(coalesce(p_datos #>> '{destinatario,cci}', '')),
      'swift', upper(trim(coalesce(p_datos #>> '{destinatario,swift}', ''))));
    if length(v_destinatario ->> 'nombre') < 2 or length(v_destinatario ->> 'banco') < 2 then
      raise exception 'Indica el beneficiario y su banco' using errcode = '22023';
    end if;
    if v_tipo = 'interbancaria' and (v_destinatario ->> 'cci' = '' or not public._cci_valido(v_destinatario ->> 'cci')) then
      raise exception 'La transferencia interbancaria necesita el CCI (20 dígitos)' using errcode = '22023';
    end if;
    if v_tipo = 'terceros' and v_destinatario ->> 'numero' = '' then
      raise exception 'Indica el número de cuenta del beneficiario' using errcode = '22023';
    end if;
    if v_tipo = 'exterior' and v_destinatario ->> 'swift' !~ '^[A-Z0-9]{8,11}$' then
      raise exception 'La transferencia al exterior necesita el código SWIFT' using errcode = '22023';
    end if;
    if coalesce(p_datos ->> 'comprobanteId', '') <> '' then
      select * into v_comp from public.fin_comprobantes c
        where c.id = (p_datos ->> 'comprobanteId')::uuid and c.empresa_id = p_empresa and c.operacion = 'compra' and c.estado = 'registrado';
      if not found then raise exception 'Elige una factura de compra pendiente' using errcode = '22023'; end if;
      if v_comp.moneda <> v_origen.moneda then raise exception 'La factura y la cuenta de cargo deben ser de la misma moneda' using errcode = '22023'; end if;
      v_contra := null;
    elsif v_contra is null or v_contra !~ '^\d{3,8}$' then
      raise exception 'Indica la cuenta contable del pago (ej. 4699 otras cuentas por pagar)' using errcode = '22023';
    end if;
  end if;

  select * into v_cfg from public.empresa_config c where c.empresa_id = p_empresa;
  v_firmas := case when coalesce(v_cfg.trf_firmas, 1) = 2 and v_monto >= coalesce(v_cfg.trf_monto_dos_firmas, 0) then 2 else 1 end;

  perform pg_advisory_xact_lock(hashtextextended('trf' || p_empresa::text, 0));
  select coalesce(max(t.numero), 0) + 1 into v_numero from public.fin_transferencias t where t.empresa_id = p_empresa;

  -- Si quien la prepara es firmante, su solicitud cuenta como 1.ª firma
  if public._trf_firmante(p_empresa) then
    v_firmas_json := jsonb_build_array(jsonb_build_object('usuarioId', (select auth.uid()), 'nombre', v_nombre, 'fecha', now()));
  end if;

  insert into public.fin_transferencias (empresa_id, numero, tipo, cuenta_origen_id, cuenta_destino_id, destinatario, moneda, monto,
    comision, comprobante_id, contrapartida, concepto, firmas_requeridas, firmas, estado, solicitado_por, solicitado_nombre)
  values (p_empresa, v_numero, v_tipo, v_origen.id, v_dest.id, v_destinatario, v_origen.moneda, v_monto, v_comision, v_comp.id,
          v_contra, left(trim(p_datos ->> 'concepto'), 200), v_firmas, v_firmas_json,
          case when jsonb_array_length(v_firmas_json) >= v_firmas then 'aprobada' else 'pendiente' end,
          (select auth.uid()), v_nombre)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'numero', v_numero);
end;
$$;

-- =====================================================================
-- Firmar / rechazar
-- =====================================================================
create or replace function public.fin_firmar_transferencia(p_empresa uuid, p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v public.fin_transferencias;
  v_firmas jsonb;
begin
  if not public._trf_firmante(p_empresa) then
    raise exception 'Solo el dueño o un administrador autorizan transferencias' using errcode = '42501';
  end if;
  select * into v from public.fin_transferencias t where t.id = p_id and t.empresa_id = p_empresa for update;
  if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  if v.estado <> 'pendiente' then raise exception 'La solicitud ya no está pendiente' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(v.firmas) f where (f ->> 'usuarioId')::uuid = (select auth.uid())) then
    raise exception 'Ya firmaste esta solicitud: falta la firma de otro autorizado' using errcode = '22023';
  end if;
  v_firmas := v.firmas || jsonb_build_array(jsonb_build_object('usuarioId', (select auth.uid()), 'nombre', public._conta_nombre(), 'fecha', now()));
  update public.fin_transferencias
     set firmas = v_firmas, estado = case when jsonb_array_length(v_firmas) >= v.firmas_requeridas then 'aprobada' else 'pendiente' end
   where id = p_id;
  return case when jsonb_array_length(v_firmas) >= v.firmas_requeridas then 'aprobada' else 'pendiente' end;
end;
$$;

create or replace function public.fin_rechazar_transferencia(p_empresa uuid, p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public._trf_firmante(p_empresa) then
    raise exception 'Solo el dueño o un administrador rechazan transferencias' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribe el motivo' using errcode = '22023'; end if;
  update public.fin_transferencias set estado = 'rechazada', motivo_rechazo = left(trim(p_motivo), 300)
   where id = p_id and empresa_id = p_empresa and estado in ('pendiente', 'aprobada');
  if not found then raise exception 'La solicitud ya fue ejecutada o no existe' using errcode = '22023'; end if;
end;
$$;

-- =====================================================================
-- Ejecutar: ya se hizo en el banco → Caja y asiento
-- =====================================================================
create or replace function public.fin_ejecutar_transferencia(p_empresa uuid, p_id uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.fin_transferencias;
  v_fecha date := coalesce((p_datos ->> 'fecha')::date, (now() at time zone 'America/Lima')::date);
  v_ref text := left(trim(coalesce(p_datos ->> 'referencia', '')), 40);
  v_tc numeric := nullif(p_datos ->> 'tipoCambio', '')::numeric;
  v_glosa text;
  v_mov uuid;
  v_mov_com uuid;
begin
  if not public.fin_tiene_alguna(p_empresa, '{finanzas}') then
    raise exception 'Solo Finanzas registra la ejecución' using errcode = '42501';
  end if;
  select * into v from public.fin_transferencias t where t.id = p_id and t.empresa_id = p_empresa for update;
  if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  if v.estado <> 'aprobada' then raise exception 'Faltan firmas: la transferencia aún no está autorizada' using errcode = '22023'; end if;
  if v_ref = '' then raise exception 'Indica el número de operación del banco' using errcode = '22023'; end if;
  v_glosa := 'TRF-' || lpad(v.numero::text, 4, '0') || ' · ' || coalesce(nullif(v.destinatario ->> 'nombre', ''), 'cuenta propia') || ' · ' || v.concepto;

  v_mov := public.fin_registrar_movimiento(p_empresa, jsonb_strip_nulls(jsonb_build_object(
    'tipo', case when v.tipo = 'propia' then 'transferencia' when v.comprobante_id is not null then 'pago' else 'egreso' end,
    'cuentaId', v.cuenta_origen_id, 'cuentaDestinoId', v.cuenta_destino_id, 'comprobanteId', v.comprobante_id,
    'contrapartida', v.contrapartida, 'fecha', v_fecha, 'monto', v.monto, 'tipoCambio', v_tc,
    'medio', 'transferencia', 'referencia', v_ref, 'glosa', v_glosa)));

  if v.comision > 0 then
    v_mov_com := public.fin_registrar_movimiento(p_empresa, jsonb_strip_nulls(jsonb_build_object(
      'tipo', 'egreso', 'cuentaId', v.cuenta_origen_id, 'contrapartida', '6391', 'fecha', v_fecha, 'monto', v.comision,
      'tipoCambio', v_tc, 'medio', 'transferencia', 'referencia', v_ref,
      'glosa', 'Comisión bancaria TRF-' || lpad(v.numero::text, 4, '0'))));
  end if;

  update public.fin_transferencias
     set estado = 'ejecutada', referencia_banco = v_ref, fecha_ejecucion = v_fecha, tipo_cambio = v_tc,
         movimiento_id = v_mov, movimiento_comision_id = v_mov_com
   where id = p_id;
end;
$$;

-- ---------- Configuración: también las firmas de transferencias ----------
create or replace function public.empresa_guardar_firmas(p_empresa uuid, p_firmas integer, p_monto numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public._es_admin_empresa(p_empresa) then
    raise exception 'Solo el dueño o un administrador' using errcode = '42501';
  end if;
  if p_firmas not between 1 and 2 or coalesce(p_monto, 0) < 0 then raise exception 'Datos inválidos' using errcode = '22023'; end if;
  insert into public.empresa_config as c (empresa_id, trf_firmas, trf_monto_dos_firmas, actualizado_por, actualizado_en)
  values (p_empresa, p_firmas, round(coalesce(p_monto, 0), 2), (select auth.uid()), now())
  on conflict (empresa_id) do update set trf_firmas = excluded.trf_firmas, trf_monto_dos_firmas = excluded.trf_monto_dos_firmas,
    actualizado_por = excluded.actualizado_por, actualizado_en = now();
end;
$$;

revoke all on function public._trf_firmante(uuid), public.fin_guardar_destinatario(uuid, uuid, jsonb),
  public.fin_solicitar_transferencia(uuid, jsonb), public.fin_firmar_transferencia(uuid, uuid),
  public.fin_rechazar_transferencia(uuid, uuid, text), public.fin_ejecutar_transferencia(uuid, uuid, jsonb),
  public.empresa_guardar_firmas(uuid, integer, numeric) from public, anon, authenticated;
grant execute on function public._trf_firmante(uuid), public.fin_guardar_destinatario(uuid, uuid, jsonb),
  public.fin_solicitar_transferencia(uuid, jsonb), public.fin_firmar_transferencia(uuid, uuid),
  public.fin_rechazar_transferencia(uuid, uuid, text), public.fin_ejecutar_transferencia(uuid, uuid, jsonb),
  public.empresa_guardar_firmas(uuid, integer, numeric) to authenticated;
