-- =====================================================================
-- COLDWORK ERP · Migración 0030 · Comprobantes de pago electrónicos (SUNAT)
-- ---------------------------------------------------------------------
-- Facturas (01), boletas (03), notas de crédito (07) y de débito (08),
-- emitidas directo a SUNAT (SEE - Del contribuyente) por su servicio web.
--
--  · Borrador sin número → al emitir se le asigna el siguiente número de su
--    serie (sin saltos) → aceptada / observada / rechazada / error.
--    Rechazada o con error de envío se corrige y se reenvía con el mismo número.
--  · Importes calculados aquí (no se confía en lo que manda el navegador).
--  · Al ser aceptada se registra sola en Finanzas → Ventas (asiento y cuenta
--    por cobrar). Si eso falla, queda anotado y se reintenta.
--  · Baja: comunicación de baja (facturas y sus notas) o resumen diario
--    (boletas y sus notas), dentro de los 7 días; al aceptarse se anula la venta.
--  · La conexión con SUNAT es la misma de las guías; client_id ya no es
--    obligatorio (solo lo usan las guías).
-- Seguridad: emiten Ventas y Contabilidad (dueño y admin incluidos);
-- consultan además Finanzas.
-- =====================================================================

-- ---------- Conexión: series de comprobantes y client_id opcional ----------
alter table public.sunat_conexion drop constraint if exists sunat_conexion_client_id_check;
alter table public.sunat_conexion
  add constraint sunat_conexion_client_id_check check (client_id = '' or client_id ~ '^[A-Za-z0-9-]{8,64}$'),
  add column serie_factura text not null default 'F001' check (serie_factura ~ '^F[A-Z0-9]{3}$'),
  add column serie_boleta  text not null default 'B001' check (serie_boleta ~ '^B[A-Z0-9]{3}$');

-- ---------- Comprobantes ----------
create table public.cpe_comprobantes (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas (id) on delete cascade,
  tipo               text not null check (tipo in ('01', '03', '07', '08')),
  serie              text not null check (serie ~ '^[FB][A-Z0-9]{3}$'),
  numero             integer check (numero is null or numero between 1 and 99999999),
  fecha_emision      date,
  hora_emision       text not null default '' check (hora_emision = '' or hora_emision ~ '^\d{2}:\d{2}:\d{2}$'),
  fecha_vencimiento  date,
  moneda             text not null default 'PEN' check (moneda in ('PEN', 'USD')),
  tipo_cambio        numeric(10, 3) check (tipo_cambio is null or (tipo_cambio > 0 and tipo_cambio < 100)),
  tercero_id         uuid not null references public.terceros (id) on delete restrict,
  -- Copia del cliente al emitir (catálogo 06): no cambia si luego se edita el tercero
  cliente            jsonb not null check (jsonb_typeof(cliente) = 'object'),
  items              jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 300),
  total_gravada      numeric(14, 2) not null default 0 check (total_gravada >= 0),
  total_exonerada    numeric(14, 2) not null default 0 check (total_exonerada >= 0),
  total_inafecta     numeric(14, 2) not null default 0 check (total_inafecta >= 0),
  igv                numeric(14, 2) not null default 0 check (igv >= 0),
  total              numeric(14, 2) not null check (total > 0),
  forma_pago         text not null default 'contado' check (forma_pago in ('contado', 'credito')),
  cuotas             jsonb not null default '[]'::jsonb check (jsonb_typeof(cuotas) = 'array' and jsonb_array_length(cuotas) <= 36),
  -- {codigo, porcentaje, monto (soles), cuenta} si la operación está sujeta a detracción
  detraccion         jsonb not null default '{}'::jsonb check (jsonb_typeof(detraccion) = 'object'),
  referencia_id      uuid references public.cpe_comprobantes (id) on delete restrict,
  motivo_codigo      text not null default '' check (motivo_codigo = '' or motivo_codigo ~ '^\d{2}$'),
  motivo_texto       text not null default '' check (length(motivo_texto) <= 250),
  observaciones      text not null default '' check (length(observaciones) <= 500),
  cuenta_contable    text not null default '7041' check (cuenta_contable ~ '^7\d{1,7}$'),
  estado             text not null default 'borrador'
                       check (estado in ('borrador', 'aceptada', 'observada', 'rechazada', 'error', 'baja_pendiente', 'anulada')),
  hash               text not null default '' check (length(hash) <= 100),
  sunat_codigo       text not null default '' check (length(sunat_codigo) <= 10),
  sunat_mensaje      text not null default '' check (length(sunat_mensaje) <= 2000),
  xml_firmado        text check (xml_firmado is null or length(xml_firmado) <= 900000),
  cdr                text check (cdr is null or length(cdr) <= 300000),
  enviado_en         timestamptz,
  venta_id           uuid references public.fin_comprobantes (id) on delete set null,
  venta_error        text not null default '' check (length(venta_error) <= 500),
  baja_motivo        text not null default '' check (length(baja_motivo) <= 100),
  creado_por         uuid references auth.users (id) on delete set null,
  creado_nombre      text not null default '',
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now(),
  unique (empresa_id, tipo, serie, numero),
  check (numero is not null or estado = 'borrador'),
  check (tipo in ('01', '03') or referencia_id is not null),
  check (moneda = 'PEN' or tipo_cambio is not null)
);
create index cpe_comprobantes_empresa_idx on public.cpe_comprobantes (empresa_id, creado_en desc);
create index cpe_comprobantes_referencia_idx on public.cpe_comprobantes (referencia_id) where referencia_id is not null;
create index cpe_comprobantes_venta_idx on public.cpe_comprobantes (venta_id) where venta_id is not null;

-- ---------- Bajas: comunicación de baja (RA) y resumen diario (RC) ----------
create table public.cpe_bajas (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas (id) on delete cascade,
  tipo             text not null check (tipo in ('RA', 'RC')),
  fecha            date not null,
  correlativo      integer not null check (correlativo between 1 and 99999),
  fecha_referencia date not null,
  comprobante_id   uuid not null references public.cpe_comprobantes (id) on delete cascade,
  motivo           text not null check (length(trim(motivo)) between 3 and 100),
  estado           text not null default 'preparada' check (estado in ('preparada', 'pendiente', 'aceptada', 'rechazada', 'error')),
  ticket           text not null default '' check (length(ticket) <= 60),
  sunat_codigo     text not null default '' check (length(sunat_codigo) <= 10),
  sunat_mensaje    text not null default '' check (length(sunat_mensaje) <= 2000),
  xml_firmado      text check (xml_firmado is null or length(xml_firmado) <= 300000),
  cdr              text check (cdr is null or length(cdr) <= 300000),
  creado_por       uuid references auth.users (id) on delete set null,
  creado_nombre    text not null default '',
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  unique (empresa_id, tipo, fecha, correlativo)
);
create index cpe_bajas_comprobante_idx on public.cpe_bajas (comprobante_id);

alter table public.cpe_comprobantes enable row level security;
alter table public.cpe_bajas enable row level security;
create policy cpe_comprobantes_ver on public.cpe_comprobantes for select to authenticated
  using (public.fin_tiene_alguna(empresa_id, '{ventas,contabilidad,finanzas}'));
create policy cpe_bajas_ver on public.cpe_bajas for select to authenticated
  using (public.fin_tiene_alguna(empresa_id, '{ventas,contabilidad,finanzas}'));
revoke all on public.cpe_comprobantes, public.cpe_bajas from public, anon, authenticated;
grant select on public.cpe_comprobantes, public.cpe_bajas to authenticated;

-- =====================================================================
-- Conexión (se amplía: series y client_id opcional)
-- =====================================================================

create or replace function public.sunat_estado(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.sunat_conexion;
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica,ventas,contabilidad}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into c from public.sunat_conexion where empresa_id = p_empresa;
  if not found then
    return jsonb_build_object('configurado', false);
  end if;
  return jsonb_build_object(
    'configurado', true,
    'guias', c.client_id <> '',
    'clientId', case when c.client_id <> '' then '••••' || right(c.client_id, 4) else '' end,
    'usuarioSol', c.usuario_sol,
    'certTitular', c.cert_titular,
    'certRuc', c.cert_ruc,
    'certVence', c.cert_vence,
    'serie', c.serie,
    'serieFactura', c.serie_factura,
    'serieBoleta', c.serie_boleta,
    'partidaUbigeo', c.partida_ubigeo,
    'partidaDireccion', c.partida_direccion,
    'probadoEn', c.probado_en,
    'probadoOk', c.probado_ok,
    'probadoMensaje', c.probado_mensaje,
    'actualizadoEn', c.actualizado_en
  );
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
                                          serie, serie_factura, serie_boleta, partida_ubigeo, partida_direccion,
                                          actualizado_por, actualizado_en, probado_en, probado_ok, probado_mensaje)
  values (p_empresa, coalesce(trim(p_datos ->> 'clientId'), ''), upper(trim(p_datos ->> 'usuarioSol')), p_datos ->> 'secreto',
          left(coalesce(p_datos ->> 'certTitular', ''), 200), coalesce(p_datos ->> 'certRuc', ''),
          nullif(p_datos ->> 'certVence', '')::date,
          upper(coalesce(nullif(trim(p_datos ->> 'serie'), ''), 'T001')),
          upper(coalesce(nullif(trim(p_datos ->> 'serieFactura'), ''), 'F001')),
          upper(coalesce(nullif(trim(p_datos ->> 'serieBoleta'), ''), 'B001')),
          coalesce(trim(p_datos ->> 'partidaUbigeo'), ''), left(trim(coalesce(p_datos ->> 'partidaDireccion', '')), 200),
          (select auth.uid()), now(), null, null, '')
  on conflict (empresa_id) do update set
    client_id = excluded.client_id, usuario_sol = excluded.usuario_sol, secreto = excluded.secreto,
    cert_titular = excluded.cert_titular, cert_ruc = excluded.cert_ruc, cert_vence = excluded.cert_vence,
    serie = excluded.serie, serie_factura = excluded.serie_factura, serie_boleta = excluded.serie_boleta,
    partida_ubigeo = excluded.partida_ubigeo, partida_direccion = excluded.partida_direccion,
    actualizado_por = excluded.actualizado_por, actualizado_en = now(),
    probado_en = case when c.secreto = excluded.secreto and c.client_id = excluded.client_id and c.usuario_sol = excluded.usuario_sol
                      then c.probado_en end,
    probado_ok = case when c.secreto = excluded.secreto and c.client_id = excluded.client_id and c.usuario_sol = excluded.usuario_sol
                      then c.probado_ok end,
    probado_mensaje = case when c.secreto = excluded.secreto and c.client_id = excluded.client_id and c.usuario_sol = excluded.usuario_sol
                      then c.probado_mensaje else '' end;
end;
$$;

/** Credenciales para comprobantes: el secreto va CIFRADO (solo la API lo abre). */
create or replace function public.cpe_credenciales(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.sunat_conexion;
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,contabilidad}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  select * into c from public.sunat_conexion where empresa_id = p_empresa;
  if not found then
    raise exception 'La empresa aún no conecta su cuenta de SUNAT (Configuración → Conexión con SUNAT)' using errcode = 'P0002';
  end if;
  return jsonb_build_object('usuarioSol', c.usuario_sol, 'secreto', c.secreto,
                            'serieFactura', c.serie_factura, 'serieBoleta', c.serie_boleta);
end;
$$;

-- =====================================================================
-- Comprobantes
-- =====================================================================

/** Tipo de documento del tercero → catálogo 06 de SUNAT. */
create or replace function public._cpe_tipo_doc(p_tipo text)
returns text language sql immutable set search_path = '' as $$
  select case p_tipo when 'RUC' then '6' when 'DNI' then '1' when 'CE' then '4' else '0' end;
$$;

/**
 * Guarda un borrador (o corrige uno rechazado o con error de envío).
 * Los importes se calculan aquí a partir de cantidad, valor unitario (sin IGV) y afectación.
 */
create or replace function public.cpe_guardar(p_empresa uuid, p_id uuid, p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actual public.cpe_comprobantes;
  v_tipo text := coalesce(p_datos ->> 'tipo', '');
  v_ter public.terceros;
  v_ref public.cpe_comprobantes;
  v_cred public.sunat_conexion;
  v_serie text;
  v_moneda text := coalesce(nullif(p_datos ->> 'moneda', ''), 'PEN');
  v_tc numeric := nullif(p_datos ->> 'tipoCambio', '')::numeric;
  v_f numeric;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_cant numeric;
  v_vu numeric;
  v_afec text;
  v_valor numeric;
  v_igv_l numeric;
  v_grav numeric := 0;
  v_exo numeric := 0;
  v_ina numeric := 0;
  v_igv numeric := 0;
  v_total numeric;
  v_forma text := coalesce(nullif(p_datos ->> 'formaPago', ''), 'contado');
  v_cuotas jsonb := '[]'::jsonb;
  v_cuota jsonb;
  v_suma_cuotas numeric := 0;
  v_venc date;
  v_det jsonb := coalesce(p_datos -> 'detraccion', '{}'::jsonb);
  v_det_ok jsonb := '{}'::jsonb;
  v_det_pct numeric;
  v_det_doc numeric := 0;
  v_cuenta_det text;
  v_neto numeric;
  v_hoy date := public._ope_hoy();
  v_motivo text := coalesce(p_datos ->> 'motivoCodigo', '');
  v_cc text := coalesce(nullif(p_datos ->> 'cuentaContable', ''), '7041');
  v_ya_nc numeric;
  v_id uuid;
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,contabilidad}') then
    raise exception 'Solo Ventas o Contabilidad emiten comprobantes' using errcode = '42501';
  end if;
  if jsonb_typeof(p_datos) <> 'object' then raise exception 'Datos inválidos' using errcode = '22023'; end if;
  if v_tipo not in ('01', '03', '07', '08') then raise exception 'Tipo de comprobante no válido' using errcode = '22023'; end if;
  if v_moneda not in ('PEN', 'USD') then raise exception 'Moneda no válida' using errcode = '22023'; end if;
  if v_moneda = 'USD' and (v_tc is null or v_tc <= 0 or v_tc >= 100) then
    raise exception 'Indica el tipo de cambio para comprobantes en dólares' using errcode = '22023';
  end if;
  v_f := case when v_moneda = 'USD' then v_tc else 1 end;
  if v_cc !~ '^7\d{1,7}$' then raise exception 'La venta va a una cuenta de ingresos (70 a 79)' using errcode = '22023'; end if;

  if p_id is not null then
    select * into v_actual from public.cpe_comprobantes where id = p_id and empresa_id = p_empresa for update;
    if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
    if v_actual.estado not in ('borrador', 'rechazada', 'error') then
      raise exception 'Solo se corrige un comprobante en borrador, rechazado o con error de envío' using errcode = '22023';
    end if;
    if v_actual.numero is not null and v_actual.tipo <> v_tipo then
      raise exception 'El tipo no se cambia una vez numerado' using errcode = '22023';
    end if;
  end if;

  -- Cliente
  select * into v_ter from public.terceros t where t.id = nullif(p_datos ->> 'terceroId', '')::uuid and t.empresa_id = p_empresa;
  if not found then raise exception 'Elige un cliente registrado en Clientes y proveedores' using errcode = '22023'; end if;

  -- Documento de referencia (notas)
  if v_tipo in ('07', '08') then
    select * into v_ref from public.cpe_comprobantes c
     where c.id = nullif(p_datos ->> 'referenciaId', '')::uuid and c.empresa_id = p_empresa;
    if not found or v_ref.tipo not in ('01', '03') or v_ref.estado not in ('aceptada', 'observada') then
      raise exception 'La nota debe referirse a una factura o boleta aceptada por SUNAT' using errcode = '22023';
    end if;
    if v_ref.tercero_id <> v_ter.id then raise exception 'La nota va al mismo cliente del comprobante' using errcode = '22023'; end if;
    if v_ref.moneda <> v_moneda then raise exception 'La nota va en la misma moneda del comprobante' using errcode = '22023'; end if;
    if v_tipo = '07' and v_motivo not in ('01', '02', '03', '04', '05', '06', '07', '09') then
      raise exception 'Elige el motivo de la nota de crédito' using errcode = '22023';
    end if;
    if v_tipo = '08' and v_motivo not in ('01', '02', '03') then
      raise exception 'Elige el motivo de la nota de débito' using errcode = '22023';
    end if;
    if length(trim(coalesce(p_datos ->> 'motivoTexto', ''))) < 3 then
      raise exception 'Describe el motivo de la nota' using errcode = '22023';
    end if;
    v_serie := v_ref.serie; -- F… para notas de facturas, B… para notas de boletas
  else
    select * into v_cred from public.sunat_conexion where empresa_id = p_empresa;
    v_serie := case v_tipo when '01' then coalesce(v_cred.serie_factura, 'F001') else coalesce(v_cred.serie_boleta, 'B001') end;
  end if;
  if v_actual.numero is not null then v_serie := v_actual.serie; end if;

  if v_tipo = '01' and v_ter.tipo_documento <> 'RUC' then
    raise exception 'Una factura necesita un cliente con RUC. Para personas usa boleta' using errcode = '22023';
  end if;
  if v_ter.tipo_documento = 'RUC' and v_ter.numero_documento !~ '^(10|15|17|20)\d{9}$' then
    raise exception 'El RUC del cliente no es válido' using errcode = '22023';
  end if;
  if v_ter.tipo_documento = 'DNI' and v_ter.numero_documento !~ '^\d{8}$' then
    raise exception 'El DNI del cliente debe tener 8 dígitos' using errcode = '22023';
  end if;

  -- Ítems: importes calculados aquí
  if jsonb_typeof(p_datos -> 'items') <> 'array' or jsonb_array_length(p_datos -> 'items') = 0 then
    raise exception 'Agrega al menos un ítem' using errcode = '22023';
  end if;
  if jsonb_array_length(p_datos -> 'items') > 300 then raise exception 'Máximo 300 ítems' using errcode = '22023'; end if;
  for v_item in select * from jsonb_array_elements(p_datos -> 'items') loop
    v_cant := round(coalesce(nullif(v_item ->> 'cantidad', '')::numeric, 0), 4);
    v_vu := round(coalesce(nullif(v_item ->> 'valorUnitario', '')::numeric, -1), 6);
    v_afec := coalesce(nullif(v_item ->> 'afectacion', ''), '10');
    if length(trim(coalesce(v_item ->> 'descripcion', ''))) < 2 or length(v_item ->> 'descripcion') > 500
       or v_cant <= 0 or v_cant > 99999999 or v_vu < 0 or v_vu > 999999999
       or coalesce(v_item ->> 'unidad', '') !~ '^[A-Z0-9]{2,3}$' or v_afec not in ('10', '20', '30')
       or length(coalesce(v_item ->> 'codigo', '')) > 30 then
      raise exception 'Revisa los ítems: descripción, unidad, cantidad mayor a cero y valor unitario' using errcode = '22023';
    end if;
    v_valor := round(v_cant * v_vu, 2);
    if v_valor <= 0 then raise exception 'Cada ítem debe tener importe' using errcode = '22023'; end if;
    v_igv_l := case when v_afec = '10' then round(v_valor * 0.18, 2) else 0 end;
    case v_afec when '10' then v_grav := v_grav + v_valor; when '20' then v_exo := v_exo + v_valor; else v_ina := v_ina + v_valor; end case;
    v_igv := v_igv + v_igv_l;
    v_items := v_items || jsonb_build_object(
      'descripcion', trim(v_item ->> 'descripcion'),
      'codigo', trim(coalesce(v_item ->> 'codigo', '')),
      'unidad', v_item ->> 'unidad',
      'cantidad', v_cant,
      'valorUnitario', v_vu,
      'precioUnitario', case when v_afec = '10' then round(v_vu * 1.18, 6) else v_vu end,
      'afectacion', v_afec,
      'valorVenta', v_valor,
      'igv', v_igv_l);
  end loop;
  -- IGV total sobre la base gravada (cuadra con el asiento; SUNAT tolera la diferencia de redondeo con las líneas)
  v_igv := round(v_grav * 0.18, 2);
  v_total := v_grav + v_exo + v_ina + v_igv;
  if v_total <= 0 then raise exception 'El comprobante no tiene importe' using errcode = '22023'; end if;

  -- Boleta de S/ 700 o más: el comprador se identifica
  if v_tipo = '03' and v_total * v_f >= 700 and v_ter.tipo_documento = 'OTRO' then
    raise exception 'Una boleta de S/ 700 o más necesita el DNI, RUC o carné de extranjería del cliente' using errcode = '22023';
  end if;

  -- Nota de crédito: no más de lo que queda del comprobante
  if v_tipo = '07' then
    select coalesce(sum(n.total), 0) into v_ya_nc from public.cpe_comprobantes n
     where n.referencia_id = v_ref.id and n.tipo = '07' and n.estado in ('aceptada', 'observada', 'baja_pendiente')
       and n.id is distinct from p_id;
    if v_total > v_ref.total - v_ya_nc + 0.005 then
      raise exception 'La nota de crédito supera lo que queda del comprobante (%)', v_ref.total - v_ya_nc using errcode = '22023';
    end if;
  end if;

  -- Detracción (solo facturas gravadas de más de S/ 700)
  if v_tipo = '01' and jsonb_typeof(v_det) = 'object' and coalesce(v_det ->> 'codigo', '') <> '' then
    v_det_pct := coalesce(nullif(v_det ->> 'porcentaje', '')::numeric, 0);
    if v_det ->> 'codigo' !~ '^\d{3}$' or v_det_pct <= 0 or v_det_pct > 100 then
      raise exception 'Revisa el código y el porcentaje de la detracción' using errcode = '22023';
    end if;
    if v_total * v_f <= 700 then
      raise exception 'La detracción solo aplica a operaciones de más de S/ 700' using errcode = '22023';
    end if;
    select coalesce(c.cuenta_detraccion ->> 'numero', '') into v_cuenta_det from public.empresa_config c where c.empresa_id = p_empresa;
    if coalesce(v_cuenta_det, '') = '' then
      raise exception 'Registra la cuenta de detracciones del Banco de la Nación en Configuración' using errcode = '22023';
    end if;
    -- En soles la detracción va sin decimales (como se deposita); el neto a cobrar descuenta ese mismo monto
    v_det_doc := case when v_moneda = 'PEN' then round(v_total * v_det_pct / 100, 0) else round(v_total * v_det_pct / 100, 2) end;
    v_det_ok := jsonb_build_object('codigo', v_det ->> 'codigo', 'porcentaje', v_det_pct,
                                   'monto', round(v_total * v_f * v_det_pct / 100, 0), 'cuenta', v_cuenta_det);
  end if;

  -- Forma de pago (facturas): al crédito con sus cuotas, que suman el neto a cobrar
  v_neto := v_total - v_det_doc;
  if v_forma not in ('contado', 'credito') then raise exception 'Forma de pago no válida' using errcode = '22023'; end if;
  if v_tipo <> '01' then v_forma := 'contado'; end if;
  if v_forma = 'credito' then
    if jsonb_typeof(p_datos -> 'cuotas') <> 'array' or jsonb_array_length(p_datos -> 'cuotas') = 0 then
      raise exception 'Una factura al crédito necesita al menos una cuota' using errcode = '22023';
    end if;
    for v_cuota in select * from jsonb_array_elements(p_datos -> 'cuotas') loop
      if coalesce(nullif(v_cuota ->> 'monto', '')::numeric, 0) <= 0 or coalesce(v_cuota ->> 'fecha', '') !~ '^\d{4}-\d{2}-\d{2}$'
         or (v_cuota ->> 'fecha')::date <= v_hoy then
        raise exception 'Cada cuota necesita un monto y una fecha posterior a hoy' using errcode = '22023';
      end if;
      v_suma_cuotas := v_suma_cuotas + round((v_cuota ->> 'monto')::numeric, 2);
      v_cuotas := v_cuotas || jsonb_build_object('monto', round((v_cuota ->> 'monto')::numeric, 2), 'fecha', v_cuota ->> 'fecha');
      v_venc := greatest(coalesce(v_venc, (v_cuota ->> 'fecha')::date), (v_cuota ->> 'fecha')::date);
    end loop;
    if abs(v_suma_cuotas - v_neto) > 0.009 then
      raise exception 'Las cuotas deben sumar el neto a cobrar (%)', v_neto using errcode = '22023';
    end if;
  end if;

  v_id := coalesce(p_id, gen_random_uuid());
  insert into public.cpe_comprobantes as c (id, empresa_id, tipo, serie, moneda, tipo_cambio, tercero_id, cliente, items,
    total_gravada, total_exonerada, total_inafecta, igv, total, forma_pago, cuotas, fecha_vencimiento, detraccion,
    referencia_id, motivo_codigo, motivo_texto, observaciones, cuenta_contable, creado_por, creado_nombre)
  values (v_id, p_empresa, v_tipo, v_serie, v_moneda, case when v_moneda = 'USD' then v_tc end, v_ter.id,
    jsonb_build_object('tipoDoc', public._cpe_tipo_doc(v_ter.tipo_documento), 'numero', v_ter.numero_documento,
                       'nombre', v_ter.razon_social, 'direccion', coalesce(v_ter.direccion, '')),
    v_items, v_grav, v_exo, v_ina, v_igv, v_total, v_forma, v_cuotas, v_venc, v_det_ok,
    case when v_tipo in ('07', '08') then v_ref.id end,
    case when v_tipo in ('07', '08') then v_motivo else '' end,
    case when v_tipo in ('07', '08') then left(trim(p_datos ->> 'motivoTexto'), 250) else '' end,
    left(trim(coalesce(p_datos ->> 'observaciones', '')), 500), v_cc, (select auth.uid()), public._ope_nombre())
  on conflict (id) do update set
    tipo = excluded.tipo, serie = excluded.serie, moneda = excluded.moneda, tipo_cambio = excluded.tipo_cambio,
    tercero_id = excluded.tercero_id, cliente = excluded.cliente, items = excluded.items,
    total_gravada = excluded.total_gravada, total_exonerada = excluded.total_exonerada, total_inafecta = excluded.total_inafecta,
    igv = excluded.igv, total = excluded.total, forma_pago = excluded.forma_pago, cuotas = excluded.cuotas,
    fecha_vencimiento = excluded.fecha_vencimiento, detraccion = excluded.detraccion, referencia_id = excluded.referencia_id,
    motivo_codigo = excluded.motivo_codigo, motivo_texto = excluded.motivo_texto, observaciones = excluded.observaciones,
    cuenta_contable = excluded.cuenta_contable, actualizado_en = now();

  return jsonb_build_object('id', v_id);
end;
$$;

/** Borra un borrador que aún no tiene número (no deja saltos). */
create or replace function public.cpe_eliminar(p_empresa uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,contabilidad}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  delete from public.cpe_comprobantes where id = p_id and empresa_id = p_empresa and estado = 'borrador' and numero is null;
  if not found then raise exception 'Solo se elimina un borrador que nunca se emitió' using errcode = '22023'; end if;
end;
$$;

/**
 * Antes de enviar: asigna el siguiente número de la serie (si aún no tiene) y la fecha y hora de emisión.
 * Un comprobante rechazado o con error conserva su número.
 */
create or replace function public.cpe_preparar_envio(p_empresa uuid, p_id uuid, p_hora text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.cpe_comprobantes;
  v_numero integer;
  v_hoy date := public._ope_hoy();
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,contabilidad}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if coalesce(p_hora, '') !~ '^\d{2}:\d{2}:\d{2}$' then raise exception 'Hora inválida' using errcode = '22023'; end if;
  select * into v from public.cpe_comprobantes where id = p_id and empresa_id = p_empresa for update;
  if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  if v.estado not in ('borrador', 'rechazada', 'error') then
    raise exception 'El comprobante ya fue emitido' using errcode = '22023';
  end if;
  if v.forma_pago = 'credito' and exists (select 1 from jsonb_array_elements(v.cuotas) q where (q ->> 'fecha')::date <= v_hoy) then
    raise exception 'Hay cuotas con fecha pasada: corrígelas antes de emitir' using errcode = '22023';
  end if;
  if v.referencia_id is not null and not exists (
       select 1 from public.cpe_comprobantes r where r.id = v.referencia_id and r.estado in ('aceptada', 'observada')) then
    raise exception 'El comprobante de referencia ya no está vigente' using errcode = '22023';
  end if;
  v_numero := v.numero;
  if v_numero is null then
    perform pg_advisory_xact_lock(hashtext('cpe:' || p_empresa::text || ':' || v.tipo || ':' || v.serie));
    select coalesce(max(numero), 0) + 1 into v_numero
      from public.cpe_comprobantes where empresa_id = p_empresa and tipo = v.tipo and serie = v.serie and numero is not null;
  end if;
  update public.cpe_comprobantes set
    numero = v_numero, fecha_emision = v_hoy, hora_emision = p_hora,
    fecha_vencimiento = case when forma_pago = 'credito' then fecha_vencimiento else v_hoy end,
    actualizado_en = now()
  where id = p_id;
  return jsonb_build_object('numero', v_numero, 'fechaEmision', v_hoy);
end;
$$;

/** Registra en Finanzas → Ventas un comprobante aceptado (asiento y cuenta por cobrar). */
create or replace function public._cpe_registrar_venta(p_empresa uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.cpe_comprobantes;
  v_ref_venta uuid;
  v_venta uuid;
begin
  select * into v from public.cpe_comprobantes where id = p_id and empresa_id = p_empresa;
  if v.venta_id is not null or v.estado not in ('aceptada', 'observada') then return; end if;
  if v.referencia_id is not null then
    select r.venta_id into v_ref_venta from public.cpe_comprobantes r where r.id = v.referencia_id;
  end if;
  begin
    v_venta := public.fin_registrar_comprobante(p_empresa, jsonb_build_object(
      'operacion', 'venta',
      'terceroId', v.tercero_id,
      'tipoDoc', v.tipo,
      'serie', v.serie,
      'numero', v.numero::text,
      'fechaEmision', v.fecha_emision,
      'fechaVencimiento', coalesce(v.fecha_vencimiento, v.fecha_emision),
      'moneda', v.moneda,
      'tipoCambio', v.tipo_cambio,
      'baseGravada', v.total_gravada,
      'noGravada', v.total_exonerada + v.total_inafecta,
      'igv', v.igv,
      'detraccionPorcentaje', coalesce((v.detraccion ->> 'porcentaje')::numeric, 0),
      'cuentaContable', v.cuenta_contable,
      'referenciaId', v_ref_venta,
      'glosa', left(case v.tipo when '01' then 'Factura ' when '03' then 'Boleta ' when '07' then 'Nota de crédito ' else 'Nota de débito ' end
                    || v.serie || '-' || v.numero || ' · ' || (v.cliente ->> 'nombre'), 300)));
    update public.cpe_comprobantes set venta_id = v_venta, venta_error = '' where id = p_id;
  exception when others then
    update public.cpe_comprobantes set venta_error = left('No se pudo registrar en Ventas: ' || sqlerrm, 500) where id = p_id;
  end;
end;
$$;
revoke all on function public._cpe_registrar_venta(uuid, uuid) from public, anon, authenticated;

/** La API registra la respuesta de SUNAT (aceptada / observada / rechazada) o un error de envío. */
create or replace function public.cpe_registrar_respuesta(p_empresa uuid, p_id uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_estado text := p_datos ->> 'estado';
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,contabilidad}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if v_estado not in ('aceptada', 'observada', 'rechazada', 'error') then
    raise exception 'Estado no válido' using errcode = '22023';
  end if;
  if v_estado in ('aceptada', 'observada') and coalesce(p_datos ->> 'cdr', '') = '' then
    raise exception 'Falta la constancia de SUNAT' using errcode = '22023';
  end if;
  update public.cpe_comprobantes set
    estado = v_estado,
    hash = coalesce(nullif(left(p_datos ->> 'hash', 100), ''), hash),
    xml_firmado = coalesce(p_datos ->> 'xml', xml_firmado),
    cdr = case when v_estado in ('aceptada', 'observada', 'rechazada') then coalesce(p_datos ->> 'cdr', cdr) else cdr end,
    sunat_codigo = left(coalesce(p_datos ->> 'codigo', ''), 10),
    sunat_mensaje = left(coalesce(p_datos ->> 'mensaje', ''), 2000),
    enviado_en = now(),
    actualizado_en = now()
  where id = p_id and empresa_id = p_empresa and estado in ('borrador', 'rechazada', 'error') and numero is not null;
  if not found then raise exception 'El comprobante no está por enviar' using errcode = '22023'; end if;
  if v_estado in ('aceptada', 'observada') then
    perform public._cpe_registrar_venta(p_empresa, p_id);
  end if;
end;
$$;

/** Reintenta el registro en Ventas de un comprobante aceptado. */
create or replace function public.cpe_registrar_venta(p_empresa uuid, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,contabilidad}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  perform public._cpe_registrar_venta(p_empresa, p_id);
end;
$$;

-- =====================================================================
-- Bajas
-- =====================================================================

/**
 * Prepara la baja de un comprobante aceptado: comunicación de baja (RA) para facturas y sus notas,
 * resumen diario (RC) para boletas y sus notas. Plazo: 7 días calendario desde la emisión.
 */
create or replace function public.cpe_preparar_baja(p_empresa uuid, p_id uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.cpe_comprobantes;
  v_tipo text;
  v_hoy date := public._ope_hoy();
  v_correlativo integer;
  v_id uuid;
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,contabilidad}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_motivo, ''))) not between 3 and 100 then
    raise exception 'Escribe el motivo de la baja (3 a 100 caracteres)' using errcode = '22023';
  end if;
  select * into v from public.cpe_comprobantes where id = p_id and empresa_id = p_empresa for update;
  if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  if v.estado not in ('aceptada', 'observada') then
    raise exception 'Solo se da de baja un comprobante aceptado por SUNAT' using errcode = '22023';
  end if;
  if v_hoy - v.fecha_emision > 7 then
    raise exception 'Pasaron más de 7 días desde la emisión: corrige con una nota de crédito' using errcode = '22023';
  end if;
  if exists (select 1 from public.cpe_comprobantes n where n.referencia_id = v.id and n.estado in ('aceptada', 'observada', 'baja_pendiente')) then
    raise exception 'Tiene notas emitidas: da de baja primero las notas' using errcode = '22023';
  end if;
  if v.venta_id is not null and exists (select 1 from public.fin_movimientos m where m.comprobante_id = v.venta_id and m.estado = 'registrado') then
    raise exception 'Tiene cobros registrados: anúlalos primero en Caja y bancos' using errcode = '22023';
  end if;

  v_tipo := case when left(v.serie, 1) = 'F' then 'RA' else 'RC' end;
  perform pg_advisory_xact_lock(hashtext('cpe-baja:' || p_empresa::text || ':' || v_tipo || ':' || v_hoy::text));
  select coalesce(max(correlativo), 0) + 1 into v_correlativo
    from public.cpe_bajas where empresa_id = p_empresa and tipo = v_tipo and fecha = v_hoy;
  insert into public.cpe_bajas (empresa_id, tipo, fecha, correlativo, fecha_referencia, comprobante_id, motivo, creado_por, creado_nombre)
  values (p_empresa, v_tipo, v_hoy, v_correlativo, v.fecha_emision, v.id, trim(p_motivo), (select auth.uid()), public._ope_nombre())
  returning id into v_id;
  update public.cpe_comprobantes set estado = 'baja_pendiente', baja_motivo = trim(p_motivo), actualizado_en = now() where id = v.id;
  return jsonb_build_object('id', v_id, 'tipo', v_tipo, 'fecha', v_hoy, 'correlativo', v_correlativo);
end;
$$;

/**
 * La API registra el avance de la baja: pendiente (con ticket), aceptada, rechazada o error.
 * Aceptada → el comprobante queda anulado y su venta también. Rechazada o error → vuelve a vigente.
 */
create or replace function public.cpe_registrar_baja(p_empresa uuid, p_baja uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b public.cpe_bajas;
  v public.cpe_comprobantes;
  v_estado text := p_datos ->> 'estado';
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,contabilidad}') then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if v_estado not in ('pendiente', 'aceptada', 'rechazada', 'error') then
    raise exception 'Estado no válido' using errcode = '22023';
  end if;
  select * into b from public.cpe_bajas where id = p_baja and empresa_id = p_empresa for update;
  if not found then raise exception 'No encontrada' using errcode = 'P0002'; end if;
  if b.estado not in ('preparada', 'pendiente') then raise exception 'La baja ya terminó' using errcode = '22023'; end if;
  if v_estado = 'pendiente' and coalesce(p_datos ->> 'ticket', '') = '' then
    raise exception 'Falta el ticket de SUNAT' using errcode = '22023';
  end if;
  if v_estado = 'aceptada' and coalesce(p_datos ->> 'cdr', '') = '' then
    raise exception 'Falta la constancia de SUNAT' using errcode = '22023';
  end if;
  update public.cpe_bajas set
    estado = v_estado,
    ticket = coalesce(nullif(left(p_datos ->> 'ticket', 60), ''), ticket),
    xml_firmado = coalesce(p_datos ->> 'xml', xml_firmado),
    cdr = coalesce(p_datos ->> 'cdr', cdr),
    sunat_codigo = left(coalesce(p_datos ->> 'codigo', ''), 10),
    sunat_mensaje = left(coalesce(p_datos ->> 'mensaje', ''), 2000),
    actualizado_en = now()
  where id = b.id;

  if v_estado = 'aceptada' then
    update public.cpe_comprobantes set estado = 'anulada', actualizado_en = now()
     where id = b.comprobante_id returning * into v;
    if v.venta_id is not null then
      begin
        perform public.fin_anular_comprobante(p_empresa, v.venta_id, 'Baja en SUNAT: ' || b.motivo);
      exception when others then
        update public.cpe_comprobantes set venta_error = left('La baja se aceptó, pero no se pudo anular la venta: ' || sqlerrm, 500)
         where id = v.id;
      end;
    end if;
  elsif v_estado in ('rechazada', 'error') then
    update public.cpe_comprobantes set
      estado = case when sunat_codigo ~ '^[4-9]\d{3}$' then 'observada' else 'aceptada' end,
      baja_motivo = '', actualizado_en = now()
     where id = b.comprobante_id and estado = 'baja_pendiente';
  end if;
end;
$$;

revoke all on function public.cpe_credenciales(uuid), public._cpe_tipo_doc(text), public.cpe_guardar(uuid, uuid, jsonb),
  public.cpe_eliminar(uuid, uuid), public.cpe_preparar_envio(uuid, uuid, text), public.cpe_registrar_respuesta(uuid, uuid, jsonb),
  public.cpe_registrar_venta(uuid, uuid), public.cpe_preparar_baja(uuid, uuid, text), public.cpe_registrar_baja(uuid, uuid, jsonb)
  from public, anon;
grant execute on function public.cpe_credenciales(uuid), public.cpe_guardar(uuid, uuid, jsonb), public.cpe_eliminar(uuid, uuid),
  public.cpe_preparar_envio(uuid, uuid, text), public.cpe_registrar_respuesta(uuid, uuid, jsonb), public.cpe_registrar_venta(uuid, uuid),
  public.cpe_preparar_baja(uuid, uuid, text), public.cpe_registrar_baja(uuid, uuid, jsonb) to authenticated;
