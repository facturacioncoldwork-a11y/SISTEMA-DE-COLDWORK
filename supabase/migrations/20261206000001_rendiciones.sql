-- =====================================================================
-- COLDWORK ERP · Migración 0024 · Viáticos y rendición de cuentas
-- ---------------------------------------------------------------------
-- Cuando un trabajador viaja, la empresa le entrega dinero "a rendir" y él
-- registra sus gastos (comida, hospedaje, pasajes, movilidad) con foto del
-- comprobante. Contabilidad/Finanzas revisan, aprueban y contabilizan:
--
--  1. Entrega:  Debe 1413 Entregas a rendir cuenta / Haber caja o banco
--               (es un egreso de Caja: lo registra fin_registrar_movimiento).
--  2. Aprobar:  Debe 6311 Transporte · 6313 Alojamiento · 6314 Alimentación ·
--               6315 Otros gastos de viaje (+ 40111 IGV de las facturas) /
--               Haber 1413 por lo gastado.
--  3. Liquidar: si sobró, el trabajador devuelve (ingreso a caja, Haber 1413);
--               si faltó, se le reembolsa (egreso de caja, Debe 1413).
--
-- Seguridad: el trabajador solo ve y edita SUS rendiciones mientras están
-- abiertas u observadas; Finanzas/Contabilidad ven todas. Una rendición
-- aprobada ya no se edita (queda su asiento). Fotos en bucket privado.
-- =====================================================================

create table public.rend_entregas (
  id                        uuid primary key default gen_random_uuid(),
  empresa_id                uuid not null references public.empresas (id) on delete cascade,
  numero                    integer not null,
  trabajador_id             uuid not null references auth.users (id) on delete restrict,
  motivo                    text not null check (length(motivo) between 3 and 200),
  destino                   text not null default '' check (length(destino) <= 120),
  desde                     date not null,
  hasta                     date not null,
  moneda                    text not null default 'PEN' check (moneda in ('PEN', 'USD')),
  tipo_cambio               numeric(10, 3) check (tipo_cambio is null or tipo_cambio > 0),
  monto_entregado           numeric(14, 2) not null default 0 check (monto_entregado >= 0),
  movimiento_entrega_id     uuid references public.fin_movimientos (id) on delete set null,
  estado                    text not null default 'abierta'
                              check (estado in ('abierta', 'enviada', 'observada', 'aprobada', 'liquidada')),
  comentario                text not null default '' check (length(comentario) <= 500),
  asiento_id                uuid references public.conta_asientos (id) on delete set null,
  movimiento_liquidacion_id uuid references public.fin_movimientos (id) on delete set null,
  creado_por                uuid references auth.users (id) on delete set null,
  creado_en                 timestamptz not null default now(),
  enviada_en                timestamptz,
  aprobada_por              uuid references auth.users (id) on delete set null,
  aprobada_en               timestamptz,
  unique (empresa_id, numero),
  check (hasta >= desde),
  check (moneda = 'PEN' or tipo_cambio is not null)
);
create index rend_entregas_empresa_idx on public.rend_entregas (empresa_id, estado, creado_en desc);
create index rend_entregas_trabajador_idx on public.rend_entregas (trabajador_id, creado_en desc);

create table public.rend_gastos (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas (id) on delete cascade,
  entrega_id    uuid not null references public.rend_entregas (id) on delete cascade,
  fecha         date not null,
  categoria     text not null check (categoria in ('alimentacion', 'alojamiento', 'transporte', 'movilidad', 'otros')),
  -- 01 factura · 03 boleta · 12 ticket · DJ declaración jurada / planilla de movilidad (sin comprobante)
  tipo_doc      text not null check (tipo_doc in ('01', '03', '12', 'DJ')),
  ruc           text not null default '' check (ruc = '' or ruc ~ '^(10|15|17|20)\d{9}$'),
  proveedor     text not null default '' check (length(proveedor) <= 150),
  serie_numero  text not null default '' check (length(serie_numero) <= 30),
  descripcion   text not null check (length(descripcion) between 2 and 200),
  total         numeric(14, 2) not null check (total > 0),
  igv           numeric(14, 2) not null default 0 check (igv >= 0),
  foto          text,
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'aceptado', 'observado')),
  observacion   text not null default '' check (length(observacion) <= 300),
  creado_por    uuid references auth.users (id) on delete set null,
  creado_en     timestamptz not null default now(),
  check (igv <= total),
  check (tipo_doc <> '01' or (ruc <> '' and serie_numero <> ''))
);
create index rend_gastos_entrega_idx on public.rend_gastos (entrega_id, fecha);

-- ---------- Permisos ----------
create or replace function public._rend_gestor(p_empresa uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.fin_tiene_alguna(p_empresa, '{finanzas,contabilidad}');
$$;

/** ¿Puede ver la rendición? (su trabajador o Finanzas/Contabilidad) */
create or replace function public._rend_puede_ver(p_entrega uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rend_entregas e
    where e.id = p_entrega
      and (e.trabajador_id = (select auth.uid()) or public._rend_gestor(e.empresa_id))
  );
$$;

alter table public.rend_entregas enable row level security;
alter table public.rend_gastos enable row level security;
create policy rend_entregas_ver on public.rend_entregas for select to authenticated
  using (trabajador_id = (select auth.uid()) or public._rend_gestor(empresa_id));
create policy rend_gastos_ver on public.rend_gastos for select to authenticated
  using (public._rend_puede_ver(entrega_id));
revoke all on public.rend_entregas, public.rend_gastos from public, anon, authenticated;
grant select on public.rend_entregas, public.rend_gastos to authenticated;

/** La rendición, bloqueada, si quien llama puede trabajar en ella; si no, error. */
create or replace function public._rend_tomar(p_empresa uuid, p_id uuid, p_solo_gestor boolean)
returns public.rend_entregas language plpgsql security definer set search_path = '' as $$
declare
  v public.rend_entregas;
begin
  select * into v from public.rend_entregas e where e.id = p_id and e.empresa_id = p_empresa for update;
  if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  if p_solo_gestor and not public._rend_gestor(p_empresa) then
    raise exception 'Solo Finanzas o Contabilidad' using errcode = '42501';
  end if;
  if not p_solo_gestor and v.trabajador_id <> (select auth.uid()) and not public._rend_gestor(p_empresa) then
    raise exception 'No es tu rendición' using errcode = '42501';
  end if;
  return v;
end;
$$;

-- =====================================================================
-- 1. Entrega del dinero (Finanzas)
-- =====================================================================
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

  insert into public.rend_entregas (empresa_id, numero, trabajador_id, motivo, destino, desde, hasta, moneda, tipo_cambio,
                                    monto_entregado, creado_por)
  values (p_empresa, v_numero, v_trab, left(trim(p_datos ->> 'motivo'), 200), left(trim(coalesce(p_datos ->> 'destino', '')), 120),
          (p_datos ->> 'desde')::date, (p_datos ->> 'hasta')::date, v_moneda,
          case when v_moneda = 'USD' then v_tc end, v_monto, (select auth.uid()))
  returning id into v_id;

  -- El dinero sale de caja o banco: Debe 1413 / Haber cuenta (asiento automático de Finanzas)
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

-- =====================================================================
-- 2. Gastos (el trabajador, mientras la rendición está abierta u observada)
-- =====================================================================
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
  -- Factura: el IGV es crédito fiscal (se separa). Boleta, ticket y declaración jurada: todo es gasto.
  if v_tipo = '01' then
    v_igv := coalesce(nullif(p_datos ->> 'igv', '')::numeric, round(v_total * 18 / 118, 2));
  end if;
  insert into public.rend_gastos (empresa_id, entrega_id, fecha, categoria, tipo_doc, ruc, proveedor, serie_numero,
                                  descripcion, total, igv, foto, creado_por)
  values (p_empresa, p_entrega, v_fecha, p_datos ->> 'categoria', v_tipo, coalesce(trim(p_datos ->> 'ruc'), ''),
          left(trim(coalesce(p_datos ->> 'proveedor', '')), 150), upper(left(trim(coalesce(p_datos ->> 'serieNumero', '')), 30)),
          left(trim(p_datos ->> 'descripcion'), 200), v_total, round(v_igv, 2), v_foto, (select auth.uid()))
  returning id into v_id;
  -- Si estaba observada, el gasto nuevo vuelve a revisión
  return v_id;
end;
$$;

create or replace function public.rend_quitar_gasto(p_empresa uuid, p_gasto uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_entrega uuid;
  v public.rend_entregas;
begin
  select g.entrega_id into v_entrega from public.rend_gastos g where g.id = p_gasto and g.empresa_id = p_empresa;
  if v_entrega is null then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  v := public._rend_tomar(p_empresa, v_entrega, false);
  if v.estado not in ('abierta', 'observada') then
    raise exception 'La rendición ya fue enviada: no se quitan gastos' using errcode = '22023';
  end if;
  delete from public.rend_gastos where id = p_gasto;
end;
$$;

create or replace function public.rend_enviar(p_empresa uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.rend_entregas := public._rend_tomar(p_empresa, p_id, false);
begin
  if v.estado not in ('abierta', 'observada') then raise exception 'Ya fue enviada' using errcode = '22023'; end if;
  if not exists (select 1 from public.rend_gastos g where g.entrega_id = p_id) then
    raise exception 'Agrega al menos un gasto antes de enviar' using errcode = '22023';
  end if;
  update public.rend_gastos set estado = 'pendiente', observacion = '' where entrega_id = p_id and estado = 'observado';
  update public.rend_entregas set estado = 'enviada', enviada_en = now() where id = p_id;
end;
$$;

-- =====================================================================
-- 3. Revisión (Finanzas o Contabilidad)
-- =====================================================================
create or replace function public.rend_revisar_gasto(p_empresa uuid, p_gasto uuid, p_estado text, p_observacion text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_entrega uuid;
  v public.rend_entregas;
begin
  if p_estado not in ('aceptado', 'observado') then raise exception 'Estado inválido' using errcode = '22023'; end if;
  select g.entrega_id into v_entrega from public.rend_gastos g where g.id = p_gasto and g.empresa_id = p_empresa;
  if v_entrega is null then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  v := public._rend_tomar(p_empresa, v_entrega, true);
  if v.estado <> 'enviada' then raise exception 'Solo se revisa una rendición enviada' using errcode = '22023'; end if;
  update public.rend_gastos
     set estado = p_estado, observacion = case when p_estado = 'observado' then left(trim(coalesce(p_observacion, '')), 300) else '' end
   where id = p_gasto;
end;
$$;

/** Devuelve la rendición al trabajador para que corrija (con comentario). */
create or replace function public.rend_observar(p_empresa uuid, p_id uuid, p_comentario text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.rend_entregas := public._rend_tomar(p_empresa, p_id, true);
begin
  if v.estado <> 'enviada' then raise exception 'Solo se observa una rendición enviada' using errcode = '22023'; end if;
  if length(trim(coalesce(p_comentario, ''))) < 3 then raise exception 'Escribe qué debe corregir' using errcode = '22023'; end if;
  update public.rend_entregas set estado = 'observada', comentario = left(trim(p_comentario), 500) where id = p_id;
end;
$$;

/** Aprueba y contabiliza: Debe gastos (+ IGV de facturas) / Haber 1413. */
create or replace function public.rend_aprobar(p_empresa uuid, p_id uuid, p_fecha date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v public.rend_entregas := public._rend_tomar(p_empresa, p_id, true);
  v_f numeric;
  v_lineas jsonb;
  v_total numeric;
  v_asiento uuid;
  v_nombre text;
begin
  if v.estado <> 'enviada' then raise exception 'Solo se aprueba una rendición enviada' using errcode = '22023'; end if;
  if exists (select 1 from public.rend_gastos g where g.entrega_id = p_id and g.estado <> 'aceptado') then
    raise exception 'Acepta todos los gastos (o devuélvela al trabajador para que corrija los observados)' using errcode = '22023';
  end if;
  v_f := case when v.moneda = 'USD' then v.tipo_cambio else 1 end;
  select coalesce(sum(g.total), 0) into v_total from public.rend_gastos g where g.entrega_id = p_id;
  select coalesce(nullif(trim(p.nombre), ''), 'Trabajador') into v_nombre from public.perfiles p where p.id = v.trabajador_id;

  select jsonb_agg(x) into v_lineas from (
    select jsonb_build_object('cuenta', c.cuenta, 'debe', round(sum(g.total - g.igv) * v_f, 2), 'haber', 0,
                              'glosa', c.nombre) as x
    from public.rend_gastos g
    join (values ('alimentacion', '6314', 'Alimentación'), ('alojamiento', '6313', 'Alojamiento'),
                 ('transporte', '6311', 'Transporte'), ('movilidad', '6311', 'Movilidad'), ('otros', '6315', 'Otros gastos de viaje'))
         as c(categoria, cuenta, nombre) on c.categoria = g.categoria
    where g.entrega_id = p_id
    group by c.cuenta, c.nombre
    union all
    select jsonb_build_object('cuenta', '40111', 'debe', round(sum(g.igv) * v_f, 2), 'haber', 0, 'glosa', 'IGV de facturas')
    from public.rend_gastos g where g.entrega_id = p_id having sum(g.igv) > 0
  ) t;
  -- El haber cuadra con la suma redondeada del debe
  v_lineas := v_lineas || jsonb_build_array(jsonb_build_object(
    'cuenta', '1413', 'debe', 0,
    'haber', (select sum((l ->> 'debe')::numeric) from jsonb_array_elements(v_lineas) l),
    'glosa', 'Rendición REN-' || lpad(v.numero::text, 4, '0')));

  v_asiento := public._conta_asiento_auto(
    p_empresa, coalesce(p_fecha, (now() at time zone 'America/Lima')::date), 'diario',
    'Rendición de cuentas REN-' || lpad(v.numero::text, 4, '0') || ' · ' || v_nombre || ' · ' || v.motivo,
    jsonb_build_object('tipo', 'rendicion', 'numero', 'REN-' || lpad(v.numero::text, 4, '0')),
    v_lineas);
  update public.rend_entregas
     set estado = 'aprobada', asiento_id = v_asiento, aprobada_por = (select auth.uid()), aprobada_en = now(), comentario = ''
   where id = p_id;
  return v_asiento;
end;
$$;

/** Cierra la diferencia: el trabajador devuelve lo que sobró o se le reembolsa lo que puso de su bolsillo. */
create or replace function public.rend_liquidar(p_empresa uuid, p_id uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.rend_entregas := public._rend_tomar(p_empresa, p_id, true);
  v_gastado numeric;
  v_dif numeric;
  v_mov uuid;
begin
  if not public.fin_tiene_alguna(p_empresa, '{finanzas}') then
    raise exception 'Solo Finanzas mueve caja' using errcode = '42501';
  end if;
  if v.estado <> 'aprobada' then raise exception 'Primero se aprueba la rendición' using errcode = '22023'; end if;
  select coalesce(sum(g.total), 0) into v_gastado from public.rend_gastos g where g.entrega_id = p_id;
  v_dif := v.monto_entregado - v_gastado;
  if v_dif <> 0 then
    if coalesce(p_datos ->> 'cuentaId', '') = '' then
      raise exception 'Elige la caja o banco de la devolución o el reembolso' using errcode = '22023';
    end if;
    v_mov := public.fin_registrar_movimiento(p_empresa, jsonb_build_object(
      'tipo', case when v_dif > 0 then 'ingreso' else 'egreso' end,
      'cuentaId', p_datos ->> 'cuentaId', 'fecha', coalesce(p_datos ->> 'fecha', (now() at time zone 'America/Lima')::date::text),
      'monto', abs(v_dif), 'tipoCambio', v.tipo_cambio, 'contrapartida', '1413', 'medio', coalesce(p_datos ->> 'medio', 'efectivo'),
      'referencia', 'REN-' || lpad(v.numero::text, 4, '0'),
      'glosa', case when v_dif > 0 then 'Devolución de saldo no gastado REN-' else 'Reembolso al trabajador REN-' end
               || lpad(v.numero::text, 4, '0')));
  end if;
  update public.rend_entregas set estado = 'liquidada', movimiento_liquidacion_id = v_mov where id = p_id;
end;
$$;

revoke all on function public._rend_gestor(uuid), public._rend_puede_ver(uuid), public._rend_tomar(uuid, uuid, boolean),
  public.rend_crear_entrega(uuid, jsonb), public.rend_agregar_gasto(uuid, uuid, jsonb), public.rend_quitar_gasto(uuid, uuid),
  public.rend_enviar(uuid, uuid), public.rend_revisar_gasto(uuid, uuid, text, text), public.rend_observar(uuid, uuid, text),
  public.rend_aprobar(uuid, uuid, date), public.rend_liquidar(uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public._rend_gestor(uuid), public._rend_puede_ver(uuid),
  public.rend_crear_entrega(uuid, jsonb), public.rend_agregar_gasto(uuid, uuid, jsonb), public.rend_quitar_gasto(uuid, uuid),
  public.rend_enviar(uuid, uuid), public.rend_revisar_gasto(uuid, uuid, text, text), public.rend_observar(uuid, uuid, text),
  public.rend_aprobar(uuid, uuid, date), public.rend_liquidar(uuid, uuid, jsonb)
  to authenticated;

-- ---------- Fotos de comprobantes: bucket privado, carpeta empresa/rendición ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rendiciones', 'rendiciones', false, 3145728, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create or replace function public._rend_carpeta(p_nombre text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return split_part(p_nombre, '/', 2)::uuid;
exception when others then
  return null;
end;
$$;
grant execute on function public._rend_carpeta(text) to authenticated;

create policy rend_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'rendiciones' and public._rend_puede_ver(public._rend_carpeta(name)));
create policy rend_fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'rendiciones' and public._rend_puede_ver(public._rend_carpeta(name)));
