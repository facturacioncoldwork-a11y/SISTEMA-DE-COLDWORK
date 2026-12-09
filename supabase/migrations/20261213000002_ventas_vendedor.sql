-- =====================================================================
-- COLDWORK ERP · Migración 0033 · Módulo Ventas para el vendedor
-- ---------------------------------------------------------------------
-- Quien tiene el área `comercial` solo vende:
--  · Cotiza productos (serie VENTA), servicios y proyectos.
--  · Ve las cotizaciones de todo el equipo, pero SOLO cambia las suyas.
--  · Consulta el catálogo: producto, stock disponible y precio de venta.
--    Nunca ve el costo de compra ni mueve inventario.
--  · Registra y corrige clientes (no proveedores).
--  · No emite comprobantes ni entra a Finanzas, Contabilidad ni Almacén.
--
-- Seguridad (habrá pentest):
--  · Las reglas van en la base: el navegador no decide nada.
--  · El precio de venta lo fijan Ventas (coordinador) o Logística, no el vendedor.
--  · El catálogo sale por una función que no devuelve costos.
-- Velocidad: índice para "mis cotizaciones".
-- =====================================================================

-- ---------- Cotizaciones de productos ----------
alter table public.ope_cotizaciones drop constraint if exists ope_cotizaciones_serie_check;
alter table public.ope_cotizaciones
  add constraint ope_cotizaciones_serie_check check (serie in ('PROY', 'SERV', 'VENTA'));
create index if not exists ope_cot_empresa_autor_idx on public.ope_cotizaciones (empresa_id, creado_por, fecha desc);

drop policy if exists ope_cot_ver on public.ope_cotizaciones;
create policy ope_cot_ver on public.ope_cotizaciones for select to authenticated
  using (public.fin_tiene_alguna(empresa_id, '{ventas,comercial,finanzas}'));

/** ¿Puede cambiar ESTA cotización? Ventas, cualquiera; el vendedor, solo las que él creó. */
create or replace function public._ven_puede_cot(p_empresa uuid, p_creado_por uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.fin_tiene_alguna(p_empresa, '{ventas}')
      or (public.fin_tiene_alguna(p_empresa, '{comercial}') and p_creado_por is not distinct from (select auth.uid()));
$$;
revoke all on function public._ven_puede_cot(uuid, uuid) from public, anon, authenticated;

create or replace function public.ope_guardar_cotizacion(p_empresa uuid, p_id uuid, p_datos jsonb, p_version integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actual public.ope_cotizaciones;
  v_serie text := p_datos ->> 'serie';
  v_cliente uuid := public._ope_uuid(p_datos ->> 'clienteId');
  v_valor numeric(14, 2);
  v_doc jsonb;
  v_anio integer := extract(year from public._ope_hoy());
  v_numero text;
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,comercial}') then
    raise exception 'Solo el área de Ventas puede editar cotizaciones' using errcode = '42501';
  end if;
  if jsonb_typeof(p_datos) <> 'object' or jsonb_typeof(p_datos -> 'secciones') <> 'array' or jsonb_typeof(p_datos -> 'hitos') <> 'array' then
    raise exception 'Datos de cotización inválidos' using errcode = '22023';
  end if;
  if not public._ope_cliente_ok(p_empresa, v_cliente) then
    raise exception 'El cliente no pertenece a la empresa' using errcode = '42501';
  end if;
  if coalesce(p_datos ->> 'moneda', '') not in ('PEN', 'USD') then
    raise exception 'Moneda inválida' using errcode = '22023';
  end if;

  -- El servidor recalcula el valor de venta (no se confía en el navegador)
  select coalesce(sum(round(coalesce((l ->> 'cantidad')::numeric, 0) * coalesce((l ->> 'precio')::numeric, 0), 2)), 0)
    into v_valor
  from public._ope_lineas_cot(p_datos) l;
  if v_valor < 0 then raise exception 'Los importes no pueden ser negativos' using errcode = '22023'; end if;

  v_doc := p_datos - 'id' - 'numero' - 'estado' - 'expedienteId' - 'motivoRechazo' - 'serie' - 'clienteId'
                   - 'proyecto' - 'fecha' - 'validezDias' - 'moneda' - 'creadoPor' - 'creadoPorNombre';

  select * into v_actual from public.ope_cotizaciones c where c.id = p_id for update;
  if found then
    if v_actual.empresa_id <> p_empresa then raise exception 'No encontrado' using errcode = 'P0002'; end if;
    if not public._ven_puede_cot(p_empresa, v_actual.creado_por) then
      raise exception 'Solo puedes cambiar tus propias cotizaciones' using errcode = '42501';
    end if;
    if v_actual.estado <> 'borrador' then
      raise exception 'Solo se edita una cotización en borrador' using errcode = '22023';
    end if;
    if v_actual.version <> p_version then
      raise exception 'Alguien más cambió esta cotización. Recarga para ver los cambios.' using errcode = '40001';
    end if;
    update public.ope_cotizaciones set
      cliente_id = v_cliente,
      proyecto = public._ope_texto(p_datos ->> 'proyecto', 300),
      fecha = coalesce((p_datos ->> 'fecha')::date, fecha),
      validez_dias = least(greatest(coalesce((p_datos ->> 'validezDias')::integer, 7), 1), 365),
      moneda = p_datos ->> 'moneda',
      valor_venta = v_valor,
      total = round(v_valor * 1.18, 2),
      datos = v_doc,
      version = version + 1,
      actualizado_en = now()
    where id = p_id;
    return jsonb_build_object('numero', v_actual.numero, 'version', v_actual.version + 1);
  end if;

  if v_serie not in ('PROY', 'SERV', 'VENTA') then raise exception 'Serie inválida' using errcode = '22023'; end if;
  v_numero := public._ope_prefijo_cot(p_empresa) || v_serie || v_anio
              || lpad(public._ope_siguiente(p_empresa, 'COT-' || v_anio)::text, 5, '0');
  insert into public.ope_cotizaciones
    (id, empresa_id, serie, numero, cliente_id, proyecto, fecha, validez_dias, moneda, valor_venta, total, datos, creado_por)
  values
    (p_id, p_empresa, v_serie, v_numero, v_cliente, public._ope_texto(p_datos ->> 'proyecto', 300),
     coalesce((p_datos ->> 'fecha')::date, public._ope_hoy()),
     least(greatest(coalesce((p_datos ->> 'validezDias')::integer, 7), 1), 365),
     p_datos ->> 'moneda', v_valor, round(v_valor * 1.18, 2), v_doc, (select auth.uid()));
  return jsonb_build_object('numero', v_numero, 'version', 1);
end;
$$;

create or replace function public.ope_estado_cotizacion(p_empresa uuid, p_id uuid, p_estado text, p_motivo text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actual public.ope_cotizaciones;
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,comercial}') then
    raise exception 'Solo el área de Ventas puede cambiar cotizaciones' using errcode = '42501';
  end if;
  select * into v_actual from public.ope_cotizaciones c where c.id = p_id and c.empresa_id = p_empresa for update;
  if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  if not public._ven_puede_cot(p_empresa, v_actual.creado_por) then
    raise exception 'Solo puedes cambiar tus propias cotizaciones' using errcode = '42501';
  end if;
  if not ((v_actual.estado = 'borrador' and p_estado = 'enviada')
       or (v_actual.estado = 'enviada' and p_estado in ('borrador', 'rechazada'))
       or (v_actual.estado = 'rechazada' and p_estado = 'borrador')) then
    raise exception 'Ese cambio de estado no está permitido' using errcode = '22023';
  end if;
  if p_estado = 'enviada' and (v_actual.cliente_id is null or v_actual.valor_venta <= 0) then
    raise exception 'Falta el cliente o los importes' using errcode = '22023';
  end if;
  update public.ope_cotizaciones set
    estado = p_estado,
    fecha = case when p_estado = 'enviada' then public._ope_hoy() else fecha end,
    motivo_rechazo = case when p_estado = 'rechazada' then coalesce(public._ope_texto(p_motivo, 300), 'Sin motivo') else null end,
    version = version + 1,
    actualizado_en = now()
  where id = p_id;
end;
$$;

/** El cliente aprobó: la cotización queda aprobada y se abre (o actualiza) su servicio, todo junto. */
create or replace function public.ope_aprobar_cotizacion(
  p_empresa uuid, p_id uuid, p_orden_cliente text, p_expediente_id uuid, p_expediente jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cot public.ope_cotizaciones;
  v_exp uuid;
  v_codigo text;
  v_orden text := public._ope_texto(p_orden_cliente, 60);
  v_nota text;
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,comercial}') then
    raise exception 'Solo el área de Ventas puede aprobar cotizaciones' using errcode = '42501';
  end if;
  if v_orden = '' then raise exception 'Indica la orden del cliente' using errcode = '22023'; end if;
  if jsonb_typeof(p_expediente) <> 'object' or pg_column_size(p_expediente) > 131072 then
    raise exception 'Datos inválidos' using errcode = '22023';
  end if;
  select * into v_cot from public.ope_cotizaciones c where c.id = p_id and c.empresa_id = p_empresa for update;
  if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
  if not public._ven_puede_cot(p_empresa, v_cot.creado_por) then
    raise exception 'Solo puedes aprobar tus propias cotizaciones' using errcode = '42501';
  end if;
  if v_cot.estado <> 'enviada' then raise exception 'Solo se aprueba una cotización enviada' using errcode = '22023'; end if;

  v_nota := format('El cliente aprobó la cotización %s: orden %s.', v_cot.numero, v_orden);
  select e.id into v_exp from public.ope_expedientes e where e.id = v_cot.expediente_id and e.empresa_id = p_empresa for update;
  if v_exp is null then
    v_exp := coalesce(p_expediente_id, gen_random_uuid());
    v_codigo := 'EXP-' || extract(year from public._ope_hoy()) || '-'
                || lpad(public._ope_siguiente(p_empresa, 'EXP-' || extract(year from public._ope_hoy()))::text, 3, '0');
    insert into public.ope_expedientes (id, empresa_id, codigo, cliente_id, titulo, responsable_id, etapa, datos, creado_por)
    values (v_exp, p_empresa, v_codigo, v_cot.cliente_id, v_cot.proyecto, (select auth.uid()), 'orden_cliente',
            jsonb_build_object('solicitud', 'Cotización ' || v_cot.numero, 'tareas', '[]'::jsonb, 'compras', '[]'::jsonb,
                               'ordenesTrabajo', '[]'::jsonb,
                               'ingreso', jsonb_build_object('personal', '[]'::jsonb, 'sctrEnviado', false, 'induccion', false,
                                                             'guiaRemision', false, 'correoEnviado', false))
            || p_expediente,
            (select auth.uid()));
    insert into public.ope_expediente_historial (empresa_id, expediente_id, autor_id, autor_nombre, texto)
    values (p_empresa, v_exp, (select auth.uid()), public._ope_nombre(), 'Se abrió el servicio desde la cotización ' || v_cot.numero || '.');
  else
    update public.ope_expedientes set etapa = 'orden_cliente', datos = datos || p_expediente, version = version + 1, actualizado_en = now()
    where id = v_exp;
  end if;
  insert into public.ope_expediente_historial (empresa_id, expediente_id, autor_id, autor_nombre, texto)
  values (p_empresa, v_exp, (select auth.uid()), public._ope_nombre(), v_nota);

  update public.ope_cotizaciones set estado = 'aprobada', expediente_id = v_exp, version = version + 1, actualizado_en = now()
  where id = p_id;
  return jsonb_build_object('expedienteId', v_exp);
end;
$$;

-- ---------- Precio de venta de cada producto ----------
alter table public.productos
  add column if not exists precio_venta numeric(14, 4) check (precio_venta is null or precio_venta >= 0),
  add column if not exists moneda_venta text not null default 'PEN' check (moneda_venta in ('PEN', 'USD'));

/**
 * Catálogo para vender: producto, stock disponible (suma de todos los almacenes) y precio de
 * venta. NO devuelve costos de compra. Lo ven Ventas, el vendedor y Logística.
 */
create or replace function public.ven_catalogo(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,comercial,logistica}') then
    raise exception 'Sin acceso al catálogo' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(x order by x ->> 'nombre'), '[]'::jsonb)
    from (
      select jsonb_build_object(
               'id', p.id, 'sku', p.sku, 'nombre', p.nombre, 'descripcion', coalesce(p.descripcion, ''),
               'tipo', p.tipo, 'marca', coalesce(p.marca, ''), 'unidad', p.unidad,
               'disponible', coalesce((select sum(s.cantidad) from public.stock s where s.producto_id = p.id), 0),
               'precioVenta', p.precio_venta, 'monedaVenta', p.moneda_venta) as x
      from public.productos p
      where p.empresa_id = p_empresa and p.activo
      limit 5000
    ) c
  );
end;
$$;

/** Fija (o quita, con null) el precio de venta. Ventas (coordinador) o Logística; el vendedor no. */
create or replace function public.ven_fijar_precio(p_empresa uuid, p_producto uuid, p_precio numeric, p_moneda text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.fin_tiene_alguna(p_empresa, '{ventas,logistica}') then
    raise exception 'Solo Ventas o Logística fijan precios de venta' using errcode = '42501';
  end if;
  if p_precio is not null and (p_precio < 0 or p_precio > 99999999) then
    raise exception 'Precio inválido' using errcode = '22023';
  end if;
  if coalesce(p_moneda, '') not in ('PEN', 'USD') then
    raise exception 'Moneda inválida' using errcode = '22023';
  end if;
  update public.productos set precio_venta = round(p_precio, 4), moneda_venta = p_moneda
  where id = p_producto and empresa_id = p_empresa;
  if not found then raise exception 'No encontrado' using errcode = 'P0002'; end if;
end;
$$;

revoke all on function public.ven_catalogo(uuid), public.ven_fijar_precio(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.ven_catalogo(uuid), public.ven_fijar_precio(uuid, uuid, numeric, text) to authenticated;

-- ---------- Clientes: el vendedor registra y corrige clientes (no proveedores) ----------
create policy terceros_crear_comercial on public.terceros for insert to authenticated
  with check (public.fin_tiene_alguna(empresa_id, '{comercial}') and es_cliente and not es_proveedor);
create policy terceros_editar_comercial on public.terceros for update to authenticated
  using (public.fin_tiene_alguna(empresa_id, '{comercial}') and es_cliente and not es_proveedor)
  with check (public.fin_tiene_alguna(empresa_id, '{comercial}') and es_cliente and not es_proveedor);
