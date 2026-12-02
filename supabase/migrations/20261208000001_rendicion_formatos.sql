-- =====================================================================
-- COLDWORK ERP · Migración 0026 · Datos para los formatos de rendición
-- ---------------------------------------------------------------------
-- La "Planilla por gasto de movilidad" (inciso a1 art. 37 LIR e inciso v
-- art. 21 del Reglamento) exige, por desplazamiento: fecha, motivo, destino
-- y monto, y los datos del trabajador (nombre y DNI). Sin ellos la planilla
-- no sustenta el gasto. Se agregan:
--  · rend_entregas.trabajador_dni
--  · rend_gastos.destino, dpto, proyecto
--  · empresa_config.representante_nombre / representante_dni (quien firma
--    por la empresa; antes iba fijo en el Excel)
-- =====================================================================

alter table public.rend_entregas
  add column trabajador_dni text not null default '' check (trabajador_dni = '' or trabajador_dni ~ '^\d{8}$');

alter table public.rend_gastos
  add column destino text not null default '' check (length(destino) <= 120),
  add column dpto text not null default '' check (length(dpto) <= 40),
  add column proyecto text not null default '' check (length(proyecto) <= 40);

alter table public.empresa_config
  add column representante_nombre text not null default '' check (length(representante_nombre) <= 120),
  add column representante_dni text not null default '' check (representante_dni = '' or representante_dni ~ '^\d{8}$');

-- ---------- Entrega: también el DNI del trabajador ----------
create or replace function public.rend_crear_entrega(p_empresa uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_trab uuid := (p_datos ->> 'trabajadorId')::uuid;
  v_monto numeric := round(coalesce((p_datos ->> 'monto')::numeric, 0), 2);
  v_moneda text := coalesce(p_datos ->> 'moneda', 'PEN');
  v_tc numeric := nullif(p_datos ->> 'tipoCambio', '')::numeric;
  v_numero integer;
  v_id uuid;
  v_mov uuid;
  v_nombre text;
begin
  if not public.fin_tiene_alguna(p_empresa, '{finanzas}') then
    raise exception 'Solo Finanzas entrega dinero a rendir' using errcode = '42501';
  end if;
  if not exists (select 1 from public.miembros m where m.empresa_id = p_empresa and m.usuario_id = v_trab and m.activo) then
    raise exception 'El trabajador no es de la empresa' using errcode = '22023';
  end if;
  if v_moneda = 'USD' and coalesce(v_tc, 0) <= 0 then
    raise exception 'Indica el tipo de cambio para una entrega en dólares' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rend' || p_empresa::text, 0));
  select coalesce(max(e.numero), 0) + 1 into v_numero from public.rend_entregas e where e.empresa_id = p_empresa;
  select coalesce(nullif(trim(p.nombre), ''), 'Trabajador') into v_nombre from public.perfiles p where p.id = v_trab;

  insert into public.rend_entregas (empresa_id, numero, trabajador_id, trabajador_dni, motivo, destino, desde, hasta, moneda,
                                    tipo_cambio, monto_entregado, creado_por)
  values (p_empresa, v_numero, v_trab, coalesce(trim(p_datos ->> 'trabajadorDni'), ''),
          left(trim(p_datos ->> 'motivo'), 200), left(trim(coalesce(p_datos ->> 'destino', '')), 120),
          (p_datos ->> 'desde')::date, (p_datos ->> 'hasta')::date, v_moneda,
          case when v_moneda = 'USD' then v_tc end, v_monto, (select auth.uid()))
  returning id into v_id;

  if v_monto > 0 then
    if coalesce(p_datos ->> 'cuentaId', '') = '' then
      raise exception 'Elige de qué caja o banco sale el dinero' using errcode = '22023';
    end if;
    v_mov := public.fin_registrar_movimiento(p_empresa, jsonb_build_object(
      'tipo', 'egreso', 'cuentaId', p_datos ->> 'cuentaId', 'fecha', coalesce(p_datos ->> 'fecha', p_datos ->> 'desde'),
      'monto', v_monto, 'tipoCambio', v_tc, 'contrapartida', '1413', 'medio', coalesce(p_datos ->> 'medio', 'efectivo'),
      'referencia', 'REN-' || lpad(v_numero::text, 4, '0'),
      'glosa', 'Entrega a rendir REN-' || lpad(v_numero::text, 4, '0') || ' · ' || v_nombre || ' · ' || left(trim(p_datos ->> 'motivo'), 120)));
    update public.rend_entregas set movimiento_entrega_id = v_mov where id = v_id;
  end if;
  return jsonb_build_object('id', v_id, 'numero', v_numero);
end;
$$;

/** El trabajador (o Finanzas/Contabilidad) completa su DNI mientras la rendición no está aprobada. */
create or replace function public.rend_guardar_dni(p_empresa uuid, p_id uuid, p_dni text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.rend_entregas := public._rend_tomar(p_empresa, p_id, false);
begin
  if v.estado in ('aprobada', 'liquidada') then raise exception 'La rendición ya fue aprobada' using errcode = '22023'; end if;
  if coalesce(p_dni, '') !~ '^\d{8}$' then raise exception 'El DNI tiene 8 dígitos' using errcode = '22023'; end if;
  update public.rend_entregas set trabajador_dni = p_dni where id = p_id;
end;
$$;

-- ---------- Gasto: destino, dpto. y proyecto (para la planilla de movilidad) ----------
create or replace function public.rend_agregar_gasto(p_empresa uuid, p_entrega uuid, p_datos jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v public.rend_entregas := public._rend_tomar(p_empresa, p_entrega, false);
  v_tipo text := p_datos ->> 'tipoDoc';
  v_total numeric := round(coalesce((p_datos ->> 'total')::numeric, 0), 2);
  v_igv numeric := 0;
  v_fecha date := (p_datos ->> 'fecha')::date;
  v_foto text := nullif(p_datos ->> 'foto', '');
  v_id uuid;
begin
  if v.estado not in ('abierta', 'observada') then
    raise exception 'La rendición ya fue enviada: no se agregan gastos' using errcode = '22023';
  end if;
  if v_fecha > (now() at time zone 'America/Lima')::date then
    raise exception 'La fecha del gasto no puede ser futura' using errcode = '22023';
  end if;
  if v_foto is not null and left(v_foto, 74) <> p_empresa::text || '/' || p_entrega::text || '/' then
    raise exception 'Foto inválida' using errcode = '22023';
  end if;
  if p_datos ->> 'categoria' = 'movilidad' and length(trim(coalesce(p_datos ->> 'destino', ''))) < 2 then
    raise exception 'La movilidad necesita el destino (lo pide SUNAT en la planilla)' using errcode = '22023';
  end if;
  if v_tipo = '01' then
    v_igv := coalesce(nullif(p_datos ->> 'igv', '')::numeric, round(v_total * 18 / 118, 2));
  end if;
  insert into public.rend_gastos (empresa_id, entrega_id, fecha, categoria, tipo_doc, ruc, proveedor, serie_numero,
                                  descripcion, total, igv, foto, destino, dpto, proyecto, creado_por)
  values (p_empresa, p_entrega, v_fecha, p_datos ->> 'categoria', v_tipo, coalesce(trim(p_datos ->> 'ruc'), ''),
          left(trim(coalesce(p_datos ->> 'proveedor', '')), 150), upper(left(trim(coalesce(p_datos ->> 'serieNumero', '')), 30)),
          left(trim(p_datos ->> 'descripcion'), 200), v_total, round(v_igv, 2), v_foto,
          left(trim(coalesce(p_datos ->> 'destino', '')), 120), left(trim(coalesce(p_datos ->> 'dpto', '')), 40),
          upper(left(trim(coalesce(p_datos ->> 'proyecto', '')), 40)), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------- Configuración: también quién firma por la empresa ----------
create or replace function public.empresa_guardar_config(p_empresa uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_cuenta jsonb;
  v_cuentas jsonb := '[]'::jsonb;
  v_det jsonb := coalesce(p_datos -> 'cuentaDetraccion', '{}'::jsonb);
  v_det_ok jsonb := '{}'::jsonb;
  v_rep_dni text := trim(coalesce(p_datos ->> 'representanteDni', ''));
begin
  if not exists (select 1 from public.miembros m where m.empresa_id = p_empresa and m.usuario_id = (select auth.uid())
                 and m.activo and m.rol in ('dueno', 'admin')) then
    raise exception 'Solo el dueño o un administrador cambian la configuración' using errcode = '42501';
  end if;
  if jsonb_typeof(p_datos) <> 'object' then raise exception 'Datos inválidos' using errcode = '22023'; end if;
  if v_rep_dni <> '' and v_rep_dni !~ '^\d{8}$' then raise exception 'El DNI del representante tiene 8 dígitos' using errcode = '22023'; end if;

  for v_cuenta in select * from jsonb_array_elements(coalesce(p_datos -> 'cuentas', '[]'::jsonb)) loop
    if coalesce(v_cuenta ->> 'moneda', '') not in ('PEN', 'USD')
       or length(trim(coalesce(v_cuenta ->> 'banco', ''))) not between 2 and 60
       or coalesce(v_cuenta ->> 'numero', '') !~ '^[0-9][0-9 -]{4,28}[0-9]$'
       or not public._cci_valido(v_cuenta ->> 'cci') then
      raise exception 'Revisa las cuentas bancarias: banco, moneda, número y CCI de 20 dígitos' using errcode = '22023';
    end if;
    v_cuentas := v_cuentas || jsonb_build_object('banco', trim(v_cuenta ->> 'banco'), 'moneda', v_cuenta ->> 'moneda',
                                                 'numero', v_cuenta ->> 'numero', 'cci', coalesce(v_cuenta ->> 'cci', ''));
  end loop;

  if jsonb_typeof(v_det) = 'object' and coalesce(v_det ->> 'numero', '') <> '' then
    if (v_det ->> 'numero') !~ '^[0-9][0-9 -]{4,28}[0-9]$' or not public._cci_valido(v_det ->> 'cci') then
      raise exception 'Revisa la cuenta de detracciones' using errcode = '22023';
    end if;
    v_det_ok := jsonb_build_object('numero', v_det ->> 'numero', 'cci', coalesce(v_det ->> 'cci', ''));
  end if;

  insert into public.empresa_config as c (empresa_id, telefono, correo, web, correo_ordenes, cuentas, cuenta_detraccion,
    cot_prefijo, cot_validez_proy, cot_validez_serv, cot_detraccion, cot_notas, representante_nombre, representante_dni,
    actualizado_por, actualizado_en)
  values (
    p_empresa,
    left(trim(coalesce(p_datos ->> 'telefono', '')), 30),
    lower(trim(coalesce(p_datos ->> 'correo', ''))),
    left(trim(coalesce(p_datos ->> 'web', '')), 120),
    lower(trim(coalesce(p_datos ->> 'correoOrdenes', ''))),
    v_cuentas,
    v_det_ok,
    upper(trim(coalesce(nullif(p_datos ->> 'cotPrefijo', ''), 'COT-'))),
    coalesce((p_datos ->> 'cotValidezProy')::integer, 15),
    coalesce((p_datos ->> 'cotValidezServ')::integer, 7),
    coalesce((p_datos ->> 'cotDetraccion')::numeric, 12),
    left(coalesce(p_datos ->> 'cotNotas', ''), 1000),
    upper(left(trim(coalesce(p_datos ->> 'representanteNombre', '')), 120)),
    v_rep_dni,
    (select auth.uid()),
    now()
  )
  on conflict (empresa_id) do update set
    telefono = excluded.telefono, correo = excluded.correo, web = excluded.web, correo_ordenes = excluded.correo_ordenes,
    cuentas = excluded.cuentas, cuenta_detraccion = excluded.cuenta_detraccion, cot_prefijo = excluded.cot_prefijo,
    cot_validez_proy = excluded.cot_validez_proy, cot_validez_serv = excluded.cot_validez_serv,
    cot_detraccion = excluded.cot_detraccion, cot_notas = excluded.cot_notas,
    representante_nombre = excluded.representante_nombre, representante_dni = excluded.representante_dni,
    actualizado_por = excluded.actualizado_por, actualizado_en = excluded.actualizado_en;
end;
$$;

revoke all on function public.rend_guardar_dni(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.rend_guardar_dni(uuid, uuid, text) to authenticated;
