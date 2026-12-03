-- =====================================================================
-- COLDWORK ERP · Migración 0028 · Guías de remisión electrónicas (SUNAT)
-- ---------------------------------------------------------------------
-- Emisión directa a SUNAT (GRE remitente, tipo 09) por su API REST.
--
--  · Conexión por empresa: cada empresa registra SUS credenciales
--    (Credenciales de API SUNAT, usuario secundario SOL y certificado
--    digital). La API las cifra (AES-256-GCM) con una clave que solo está
--    en el servidor; aquí se guarda únicamente el texto cifrado.
--    Nadie las puede leer desde el navegador: ni la tabla ni las funciones
--    devuelven datos en claro.
--  · Guías: borrador → pendiente (ticket de SUNAT) → aceptada / rechazada.
--    Una rechazada se corrige y se vuelve a enviar con el mismo número.
--    La aceptada guarda el XML firmado y la constancia (CDR) de SUNAT.
--  · Numeración correlativa por serie (T001, T002…), sin saltos.
-- Seguridad: lectura y escritura solo Logística (dueño y admin incluidos);
-- la conexión solo la cambian el dueño o un administrador.
-- =====================================================================

-- ---------- Conexión con SUNAT (secretos cifrados) ----------
create table public.sunat_conexion (
  empresa_id        uuid primary key references public.empresas (id) on delete cascade,
  client_id         text not null check (client_id ~ '^[A-Za-z0-9-]{8,64}$'),
  usuario_sol       text not null check (usuario_sol ~ '^[A-Za-z0-9]{3,12}$'),
  -- client_secret, clave SOL, certificado .pfx y su contraseña, cifrados por la API
  secreto           text not null check (secreto ~ '^v1\.[A-Za-z0-9+/=._-]+$' and length(secreto) between 60 and 200000),
  cert_titular      text not null default '' check (length(cert_titular) <= 200),
  cert_ruc          text not null default '' check (cert_ruc = '' or cert_ruc ~ '^\d{11}$'),
  cert_vence        date,
  serie             text not null default 'T001' check (serie ~ '^T[A-Z0-9]{3}$'),
  partida_ubigeo    text not null default '' check (partida_ubigeo = '' or partida_ubigeo ~ '^\d{6}$'),
  partida_direccion text not null default '' check (length(partida_direccion) <= 200),
  probado_en        timestamptz,
  probado_ok        boolean,
  probado_mensaje   text not null default '' check (length(probado_mensaje) <= 300),
  actualizado_por   uuid references auth.users (id) on delete set null,
  actualizado_en    timestamptz not null default now()
);
alter table public.sunat_conexion enable row level security;
revoke all on public.sunat_conexion from public, anon, authenticated;

-- ---------- Guías de remisión ----------
create table public.gre_guias (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas (id) on delete cascade,
  serie             text not null check (serie ~ '^T[A-Z0-9]{3}$'),
  numero            integer not null check (numero between 1 and 99999999),
  fecha_emision     date,
  fecha_traslado    date not null,
  motivo            text not null check (motivo in ('01', '02', '03', '04', '05', '06', '07', '13', '14', '17')),
  motivo_detalle    text not null default '' check (length(motivo_detalle) <= 100),
  modalidad         text not null check (modalidad in ('01', '02')),
  vehiculo_m1l      boolean not null default false,
  peso              numeric(12, 3) not null check (peso > 0),
  unidad_peso       text not null default 'KGM' check (unidad_peso in ('KGM', 'TNE')),
  bultos            integer check (bultos is null or bultos between 1 and 999999),
  destinatario      jsonb not null check (jsonb_typeof(destinatario) = 'object'),
  partida           jsonb not null check (jsonb_typeof(partida) = 'object'),
  llegada           jsonb not null check (jsonb_typeof(llegada) = 'object'),
  transportista     jsonb not null default '{}'::jsonb check (jsonb_typeof(transportista) = 'object'),
  vehiculo          jsonb not null default '{}'::jsonb check (jsonb_typeof(vehiculo) = 'object'),
  conductor         jsonb not null default '{}'::jsonb check (jsonb_typeof(conductor) = 'object'),
  items             jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 300),
  documento_rel     jsonb not null default '{}'::jsonb check (jsonb_typeof(documento_rel) = 'object'),
  observaciones     text not null default '' check (length(observaciones) <= 250),
  estado            text not null default 'borrador' check (estado in ('borrador', 'pendiente', 'aceptada', 'rechazada', 'anulada')),
  ticket            text not null default '' check (length(ticket) <= 60),
  hash              text not null default '' check (length(hash) <= 100),
  sunat_codigo      text not null default '' check (length(sunat_codigo) <= 10),
  sunat_mensaje     text not null default '' check (length(sunat_mensaje) <= 1000),
  sunat_enlace      text not null default '' check (sunat_enlace = '' or sunat_enlace ~ '^https://[a-z0-9.-]*sunat\.gob\.pe/'),
  xml_firmado       text check (xml_firmado is null or length(xml_firmado) <= 600000),
  cdr               text check (cdr is null or length(cdr) <= 300000),
  enviado_en        timestamptz,
  motivo_anulacion  text not null default '' check (length(motivo_anulacion) <= 200),
  creado_por        uuid references auth.users (id) on delete set null,
  creado_nombre     text not null default '',
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  unique (empresa_id, serie, numero)
);
create index gre_guias_empresa_idx on public.gre_guias (empresa_id, creado_en desc);

alter table public.gre_guias enable row level security;
create policy gre_guias_ver on public.gre_guias for select to authenticated
  using (public.fin_tiene_alguna(empresa_id, '{logistica}'));
revoke all on public.gre_guias from public, anon, authenticated;
grant select on public.gre_guias to authenticated;

-- =====================================================================
-- Conexión
-- =====================================================================

/** Estado de la conexión, sin ningún secreto. */
create or replace function public.sunat_estado(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.sunat_conexion;
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into c from public.sunat_conexion where empresa_id = p_empresa;
  if not found then
    return jsonb_build_object('configurado', false);
  end if;
  return jsonb_build_object(
    'configurado', true,
    'clientId', '••••' || right(c.client_id, 4),
    'usuarioSol', c.usuario_sol,
    'certTitular', c.cert_titular,
    'certRuc', c.cert_ruc,
    'certVence', c.cert_vence,
    'serie', c.serie,
    'partidaUbigeo', c.partida_ubigeo,
    'partidaDireccion', c.partida_direccion,
    'probadoEn', c.probado_en,
    'probadoOk', c.probado_ok,
    'probadoMensaje', c.probado_mensaje,
    'actualizadoEn', c.actualizado_en
  );
end;
$$;

/** Datos para firmar y enviar: el secreto va CIFRADO (solo la API lo abre). */
create or replace function public.sunat_credenciales(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.sunat_conexion;
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into c from public.sunat_conexion where empresa_id = p_empresa;
  if not found then
    raise exception 'La empresa aún no conecta su cuenta de SUNAT (Configuración → Conexión con SUNAT)' using errcode = 'P0002';
  end if;
  return jsonb_build_object('clientId', c.client_id, 'usuarioSol', c.usuario_sol, 'secreto', c.secreto);
end;
$$;

create or replace function public.sunat_guardar_conexion(p_empresa uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_ruc text;
begin
  if not public._es_admin_empresa(p_empresa) then
    raise exception 'Solo el dueño o un administrador conectan SUNAT' using errcode = '42501';
  end if;
  select e.ruc into v_ruc from public.empresas e where e.id = p_empresa;
  if coalesce(v_ruc, '') !~ '^\d{11}$' then
    raise exception 'Registra primero el RUC de la empresa (Configuración → Datos de la empresa)' using errcode = '22023';
  end if;
  if coalesce(p_datos ->> 'certRuc', '') <> '' and p_datos ->> 'certRuc' <> v_ruc then
    raise exception 'El certificado digital es de otro RUC (%). Debe ser de %', p_datos ->> 'certRuc', v_ruc using errcode = '22023';
  end if;
  insert into public.sunat_conexion as c (empresa_id, client_id, usuario_sol, secreto, cert_titular, cert_ruc, cert_vence,
                                          serie, partida_ubigeo, partida_direccion, actualizado_por, actualizado_en,
                                          probado_en, probado_ok, probado_mensaje)
  values (p_empresa, trim(p_datos ->> 'clientId'), upper(trim(p_datos ->> 'usuarioSol')), p_datos ->> 'secreto',
          left(coalesce(p_datos ->> 'certTitular', ''), 200), coalesce(p_datos ->> 'certRuc', ''),
          nullif(p_datos ->> 'certVence', '')::date,
          upper(coalesce(nullif(trim(p_datos ->> 'serie'), ''), 'T001')),
          coalesce(trim(p_datos ->> 'partidaUbigeo'), ''), left(trim(coalesce(p_datos ->> 'partidaDireccion', '')), 200),
          (select auth.uid()), now(), null, null, '')
  on conflict (empresa_id) do update set
    client_id = excluded.client_id, usuario_sol = excluded.usuario_sol, secreto = excluded.secreto,
    cert_titular = excluded.cert_titular, cert_ruc = excluded.cert_ruc, cert_vence = excluded.cert_vence,
    serie = excluded.serie, partida_ubigeo = excluded.partida_ubigeo, partida_direccion = excluded.partida_direccion,
    actualizado_por = excluded.actualizado_por, actualizado_en = now(),
    -- Si cambian las credenciales, la prueba anterior ya no vale
    probado_en = case when c.secreto = excluded.secreto and c.client_id = excluded.client_id and c.usuario_sol = excluded.usuario_sol
                      then c.probado_en end,
    probado_ok = case when c.secreto = excluded.secreto and c.client_id = excluded.client_id and c.usuario_sol = excluded.usuario_sol
                      then c.probado_ok end,
    probado_mensaje = case when c.secreto = excluded.secreto and c.client_id = excluded.client_id and c.usuario_sol = excluded.usuario_sol
                      then c.probado_mensaje else '' end;
end;
$$;

create or replace function public.sunat_quitar_conexion(p_empresa uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public._es_admin_empresa(p_empresa) then
    raise exception 'Solo el dueño o un administrador desconectan SUNAT' using errcode = '42501';
  end if;
  delete from public.sunat_conexion where empresa_id = p_empresa;
end;
$$;

create or replace function public.sunat_registrar_prueba(p_empresa uuid, p_ok boolean, p_mensaje text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public._es_admin_empresa(p_empresa) then
    raise exception 'Solo el dueño o un administrador prueban la conexión' using errcode = '42501';
  end if;
  update public.sunat_conexion set probado_en = now(), probado_ok = p_ok, probado_mensaje = left(coalesce(p_mensaje, ''), 300)
   where empresa_id = p_empresa;
end;
$$;

-- =====================================================================
-- Guías
-- =====================================================================

/** Valida un documento de identidad (catálogo 06: 6 RUC, 1 DNI, 4 CE, 7 pasaporte, 0 otros). */
create or replace function public._gre_doc_valido(p_tipo text, p_numero text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_tipo
    when '6' then coalesce(p_numero, '') ~ '^(10|15|17|20)\d{9}$'
    when '1' then coalesce(p_numero, '') ~ '^\d{8}$'
    when '4' then coalesce(p_numero, '') ~ '^[A-Za-z0-9]{8,12}$'
    when '7' then coalesce(p_numero, '') ~ '^[A-Za-z0-9]{5,12}$'
    when '0' then coalesce(p_numero, '') ~ '^[A-Za-z0-9-]{1,15}$'
    else false end;
$$;

create or replace function public.gre_guardar(p_empresa uuid, p_id uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ruc text;
  v_g public.gre_guias;
  v_serie text := upper(trim(coalesce(p_datos ->> 'serie', '')));
  v_motivo text := p_datos ->> 'motivo';
  v_modalidad text := p_datos ->> 'modalidad';
  v_m1l boolean := coalesce((p_datos ->> 'vehiculoM1l')::boolean, false);
  v_dest jsonb := coalesce(p_datos -> 'destinatario', '{}'::jsonb);
  v_par jsonb := coalesce(p_datos -> 'partida', '{}'::jsonb);
  v_lle jsonb := coalesce(p_datos -> 'llegada', '{}'::jsonb);
  v_tra jsonb := coalesce(p_datos -> 'transportista', '{}'::jsonb);
  v_veh jsonb := coalesce(p_datos -> 'vehiculo', '{}'::jsonb);
  v_con jsonb := coalesce(p_datos -> 'conductor', '{}'::jsonb);
  v_items jsonb := coalesce(p_datos -> 'items', '[]'::jsonb);
  v_doc jsonb := coalesce(p_datos -> 'documentoRel', '{}'::jsonb);
  v_traslado date := (p_datos ->> 'fechaTraslado')::date;
  v_hoy date := (now() at time zone 'America/Lima')::date;
  v_item jsonb;
  v_numero integer;
  v_id uuid;
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica}') then
    raise exception 'Solo Logística emite guías de remisión' using errcode = '42501';
  end if;
  select e.ruc into v_ruc from public.empresas e where e.id = p_empresa;

  if v_serie !~ '^T[A-Z0-9]{3}$' then raise exception 'La serie empieza con T y tiene 4 caracteres (ej. T001)' using errcode = '22023'; end if;
  if v_motivo is null or v_motivo not in ('01', '02', '03', '04', '05', '06', '07', '13', '14', '17') then
    raise exception 'Motivo de traslado no válido' using errcode = '22023';
  end if;
  if v_motivo = '13' and length(trim(coalesce(p_datos ->> 'motivoDetalle', ''))) < 3 then
    raise exception 'Describe el motivo del traslado' using errcode = '22023';
  end if;
  if v_modalidad not in ('01', '02') then raise exception 'Modalidad de traslado no válida' using errcode = '22023'; end if;
  if v_traslado is null or v_traslado < v_hoy - 1 or v_traslado > v_hoy + 60 then
    raise exception 'La fecha de traslado debe ser de hoy en adelante' using errcode = '22023';
  end if;
  if coalesce((p_datos ->> 'peso')::numeric, 0) <= 0 then raise exception 'Indica el peso bruto total' using errcode = '22023'; end if;

  -- Destinatario
  if not public._gre_doc_valido(v_dest ->> 'tipoDoc', v_dest ->> 'numero') then
    raise exception 'Revisa el documento del destinatario' using errcode = '22023';
  end if;
  if length(trim(coalesce(v_dest ->> 'nombre', ''))) < 2 then raise exception 'Indica el nombre del destinatario' using errcode = '22023'; end if;
  if v_motivo = '04' and v_dest ->> 'numero' <> coalesce(v_ruc, '') then
    raise exception 'En traslados entre establecimientos el destinatario es la misma empresa' using errcode = '22023';
  end if;

  -- Puntos de partida y llegada
  if coalesce(v_par ->> 'ubigeo', '') !~ '^\d{6}$' or coalesce(v_lle ->> 'ubigeo', '') !~ '^\d{6}$' then
    raise exception 'El ubigeo de partida y de llegada tiene 6 dígitos' using errcode = '22023';
  end if;
  if length(trim(coalesce(v_par ->> 'direccion', ''))) < 3 or length(trim(coalesce(v_lle ->> 'direccion', ''))) < 3 then
    raise exception 'Indica la dirección de partida y de llegada' using errcode = '22023';
  end if;
  if v_motivo = '04' and (coalesce(v_par ->> 'establecimiento', '') !~ '^\d{4}$' or coalesce(v_lle ->> 'establecimiento', '') !~ '^\d{4}$') then
    raise exception 'Entre establecimientos se indica el código de establecimiento SUNAT (4 dígitos) de partida y llegada' using errcode = '22023';
  end if;

  -- Transporte
  if v_modalidad = '01' then
    if coalesce(v_tra ->> 'ruc', '') !~ '^(10|15|17|20)\d{9}$' or length(trim(coalesce(v_tra ->> 'nombre', ''))) < 2 then
      raise exception 'Indica el RUC y la razón social del transportista' using errcode = '22023';
    end if;
    if v_tra ->> 'ruc' = coalesce(v_ruc, '') then
      raise exception 'En transporte público el transportista es otra empresa; si llevas tú la carga, elige transporte privado' using errcode = '22023';
    end if;
  elsif not v_m1l then
    if coalesce(v_veh ->> 'placa', '') !~ '^[A-Z0-9]{5,8}$' then
      raise exception 'Indica la placa del vehículo (sin guion)' using errcode = '22023';
    end if;
    if not public._gre_doc_valido(v_con ->> 'tipoDoc', v_con ->> 'numero')
       or length(trim(coalesce(v_con ->> 'nombres', ''))) < 2 or length(trim(coalesce(v_con ->> 'apellidos', ''))) < 2
       or coalesce(v_con ->> 'licencia', '') !~ '^[A-Z0-9]{9,10}$' then
      raise exception 'Completa los datos del conductor: documento, nombres, apellidos y licencia (9 o 10 caracteres)' using errcode = '22023';
    end if;
  end if;

  -- Bienes
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'Agrega al menos un bien a trasladar' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(v_items) loop
    if length(trim(coalesce(v_item ->> 'descripcion', ''))) < 2 or length(v_item ->> 'descripcion') > 250
       or coalesce((v_item ->> 'cantidad')::numeric, 0) <= 0
       or coalesce(v_item ->> 'unidad', '') !~ '^[A-Z0-9]{2,3}$' then
      raise exception 'Revisa los bienes: descripción, cantidad mayor a cero y unidad' using errcode = '22023';
    end if;
  end loop;
  if v_doc <> '{}'::jsonb and (coalesce(v_doc ->> 'tipo', '') !~ '^\d{2}$' or coalesce(v_doc ->> 'numero', '') !~ '^[A-Z0-9]{1,4}-\d{1,8}$') then
    raise exception 'El documento relacionado va como SERIE-NÚMERO (ej. F001-123)' using errcode = '22023';
  end if;

  if p_id is not null then
    select * into v_g from public.gre_guias where id = p_id and empresa_id = p_empresa for update;
    if not found then raise exception 'No encontrada' using errcode = 'P0002'; end if;
    if v_g.estado not in ('borrador', 'rechazada') then
      raise exception 'Solo se corrige una guía en borrador o rechazada' using errcode = '22023';
    end if;
    if v_g.serie <> v_serie then raise exception 'La serie no se cambia una vez numerada' using errcode = '22023'; end if;
  else
    perform pg_advisory_xact_lock(hashtext('gre:' || p_empresa::text || ':' || v_serie));
    select coalesce(max(numero), 0) + 1 into v_numero from public.gre_guias where empresa_id = p_empresa and serie = v_serie;
  end if;

  v_id := coalesce(p_id, gen_random_uuid());
  insert into public.gre_guias as g (id, empresa_id, serie, numero, fecha_traslado, motivo, motivo_detalle, modalidad, vehiculo_m1l,
                                     peso, unidad_peso, bultos, destinatario, partida, llegada, transportista, vehiculo, conductor,
                                     items, documento_rel, observaciones, creado_por, creado_nombre)
  values (v_id, p_empresa, v_serie, coalesce(v_numero, v_g.numero), v_traslado, v_motivo, left(trim(coalesce(p_datos ->> 'motivoDetalle', '')), 100),
          v_modalidad, v_m1l, round((p_datos ->> 'peso')::numeric, 3), coalesce(nullif(p_datos ->> 'unidadPeso', ''), 'KGM'),
          nullif(p_datos ->> 'bultos', '')::integer, v_dest, v_par, v_lle,
          case when v_modalidad = '01' then v_tra else '{}'::jsonb end,
          case when v_modalidad = '02' and not v_m1l then v_veh else '{}'::jsonb end,
          case when v_modalidad = '02' and not v_m1l then v_con else '{}'::jsonb end,
          v_items, v_doc, left(trim(coalesce(p_datos ->> 'observaciones', '')), 250), (select auth.uid()), public._ope_nombre())
  on conflict (id) do update set
    fecha_traslado = excluded.fecha_traslado, motivo = excluded.motivo, motivo_detalle = excluded.motivo_detalle,
    modalidad = excluded.modalidad, vehiculo_m1l = excluded.vehiculo_m1l, peso = excluded.peso, unidad_peso = excluded.unidad_peso,
    bultos = excluded.bultos, destinatario = excluded.destinatario, partida = excluded.partida, llegada = excluded.llegada,
    transportista = excluded.transportista, vehiculo = excluded.vehiculo, conductor = excluded.conductor, items = excluded.items,
    documento_rel = excluded.documento_rel, observaciones = excluded.observaciones, actualizado_en = now();

  return jsonb_build_object('id', v_id, 'serie', v_serie, 'numero', coalesce(v_numero, v_g.numero));
end;
$$;

/** La API registra el envío (XML firmado y ticket). */
create or replace function public.gre_registrar_envio(p_empresa uuid, p_id uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  update public.gre_guias set
    estado = 'pendiente', ticket = left(p_datos ->> 'ticket', 60), hash = left(coalesce(p_datos ->> 'hash', ''), 100),
    xml_firmado = p_datos ->> 'xml', fecha_emision = (p_datos ->> 'fechaEmision')::date, enviado_en = now(),
    sunat_codigo = '', sunat_mensaje = '', cdr = null, actualizado_en = now()
  where id = p_id and empresa_id = p_empresa and estado in ('borrador', 'rechazada');
  if not found then raise exception 'La guía ya fue enviada o no existe' using errcode = '22023'; end if;
end;
$$;

/** La API registra lo que respondió SUNAT (o un error de envío, sin cambiar el estado). */
create or replace function public.gre_registrar_respuesta(p_empresa uuid, p_id uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_estado text := p_datos ->> 'estado';
  v_enlace text := coalesce(p_datos ->> 'enlace', '');
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if v_estado not in ('aceptada', 'rechazada', 'pendiente', 'error') then
    raise exception 'Estado no válido' using errcode = '22023';
  end if;
  if v_enlace !~ '^https://[a-z0-9.-]*sunat\.gob\.pe/' then v_enlace := ''; end if;
  -- Aceptada solo con la constancia (CDR) que firma SUNAT
  if v_estado = 'aceptada' and coalesce(p_datos ->> 'cdr', '') = '' then
    raise exception 'Falta la constancia de SUNAT' using errcode = '22023';
  end if;
  update public.gre_guias set
    estado = case when v_estado = 'error' then estado else v_estado end,
    sunat_codigo = left(coalesce(p_datos ->> 'codigo', ''), 10),
    sunat_mensaje = left(coalesce(p_datos ->> 'mensaje', ''), 1000),
    sunat_enlace = case when v_enlace <> '' then v_enlace else sunat_enlace end,
    cdr = coalesce(p_datos ->> 'cdr', cdr),
    actualizado_en = now()
  where id = p_id and empresa_id = p_empresa
    and (estado = 'pendiente' or (v_estado = 'error' and estado in ('borrador', 'rechazada')));
  if not found then raise exception 'La guía no está pendiente' using errcode = '22023'; end if;
end;
$$;

/** Registra que la guía se dio de baja en SUNAT Operaciones en Línea. */
create or replace function public.gre_anular(p_empresa uuid, p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Escribe el motivo' using errcode = '22023'; end if;
  update public.gre_guias set estado = 'anulada', motivo_anulacion = left(trim(p_motivo), 200), actualizado_en = now()
   where id = p_id and empresa_id = p_empresa and estado = 'aceptada';
  if not found then raise exception 'Solo se anula una guía aceptada' using errcode = '22023'; end if;
end;
$$;

/** Borra un borrador (nunca enviado). Si era el último número, la serie lo reutiliza. */
create or replace function public.gre_eliminar_borrador(p_empresa uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_g public.gre_guias;
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into v_g from public.gre_guias where id = p_id and empresa_id = p_empresa and estado = 'borrador' and enviado_en is null;
  if not found then raise exception 'Solo se elimina un borrador que nunca se envió' using errcode = '22023'; end if;
  if exists (select 1 from public.gre_guias where empresa_id = p_empresa and serie = v_g.serie and numero > v_g.numero) then
    raise exception 'Solo se elimina el último borrador de la serie (para no dejar saltos en la numeración)' using errcode = '22023';
  end if;
  delete from public.gre_guias where id = p_id;
end;
$$;

revoke all on function public.sunat_estado(uuid), public.sunat_credenciales(uuid), public.sunat_guardar_conexion(uuid, jsonb),
  public.sunat_quitar_conexion(uuid), public.sunat_registrar_prueba(uuid, boolean, text), public._gre_doc_valido(text, text),
  public.gre_guardar(uuid, uuid, jsonb), public.gre_registrar_envio(uuid, uuid, jsonb), public.gre_registrar_respuesta(uuid, uuid, jsonb),
  public.gre_anular(uuid, uuid, text), public.gre_eliminar_borrador(uuid, uuid) from public, anon;
grant execute on function public.sunat_estado(uuid), public.sunat_credenciales(uuid), public.sunat_guardar_conexion(uuid, jsonb),
  public.sunat_quitar_conexion(uuid), public.sunat_registrar_prueba(uuid, boolean, text),
  public.gre_guardar(uuid, uuid, jsonb), public.gre_registrar_envio(uuid, uuid, jsonb), public.gre_registrar_respuesta(uuid, uuid, jsonb),
  public.gre_anular(uuid, uuid, text), public.gre_eliminar_borrador(uuid, uuid) to authenticated;
