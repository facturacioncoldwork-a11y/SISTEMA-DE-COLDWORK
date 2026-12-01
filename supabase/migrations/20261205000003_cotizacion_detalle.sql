-- =====================================================================
-- COLDWORK ERP · Migración 0023 · Cotizaciones con hoja de detalle por área
-- ---------------------------------------------------------------------
-- Un área puede tener grupos (1.0 Equipos, 2.0 Componentes…) con partidas y
-- líneas de texto ("Incluye:"), como el Excel de COLD WORK. El servidor sigue
-- recalculando el valor de venta (no confía en el navegador), ahora:
--  · cuenta las partidas de los grupos si el área los tiene;
--  · ignora las líneas de texto;
--  · como el Excel: cada línea = cantidad × precio exacto, redondeada a
--    céntimos una vez, y luego se suman.
-- =====================================================================

/** Todas las líneas con precio de una cotización (de las áreas simples y de los grupos). */
create or replace function public._ope_lineas_cot(p_datos jsonb)
returns setof jsonb language sql immutable set search_path = '' as $$
  select l
  from jsonb_array_elements(coalesce(p_datos -> 'secciones', '[]'::jsonb)) s,
       lateral jsonb_array_elements(
         case when jsonb_typeof(s -> 'grupos') = 'array' and jsonb_array_length(s -> 'grupos') > 0
              then (select coalesce(jsonb_agg(x), '[]'::jsonb)
                    from jsonb_array_elements(s -> 'grupos') g, jsonb_array_elements(coalesce(g -> 'lineas', '[]'::jsonb)) x)
              else coalesce(s -> 'lineas', '[]'::jsonb) end
       ) l
  where coalesce(l ->> 'tipo', 'item') <> 'texto';
$$;
revoke all on function public._ope_lineas_cot(jsonb) from public, anon, authenticated;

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
  if not public.fin_tiene_alguna(p_empresa, '{ventas}') then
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
                   - 'proyecto' - 'fecha' - 'validezDias' - 'moneda';

  select * into v_actual from public.ope_cotizaciones c where c.id = p_id for update;
  if found then
    if v_actual.empresa_id <> p_empresa then raise exception 'No encontrado' using errcode = 'P0002'; end if;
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

  if v_serie not in ('PROY', 'SERV') then raise exception 'Serie inválida' using errcode = '22023'; end if;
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

-- ---------- Sugerencias de venta: también miran las partidas de los grupos ----------
create or replace function public.precios_sugeridos(p_empresa uuid, p_texto text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_texto text := lower(left(trim(coalesce(p_texto, '')), 120));
  v_compras jsonb := '[]'::jsonb;
  v_ventas jsonb := '[]'::jsonb;
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica,ventas}') then
    raise exception 'Sin acceso a precios' using errcode = '42501';
  end if;
  if length(v_texto) < 3 then
    return jsonb_build_object('compras', v_compras, 'ventas', v_ventas);
  end if;
  perform set_config('pg_trgm.similarity_threshold', '0.2', true);

  with candidatos as (
    select p.id, p.nombre, p.unidad, p.marca, extensions.similarity(lower(p.nombre), v_texto) as parecido
    from public.productos p
    where p.empresa_id = p_empresa and p.activo
      and (lower(p.nombre) operator(extensions.%) v_texto or lower(p.nombre) like '%' || v_texto || '%')
    order by parecido desc
    limit 6
  ),
  historial as (
    select i.producto_id, o.proveedor_id, o.fecha, o.moneda, i.costo_unitario as precio, o.numero::text as referencia
    from public.ordenes_compra_items i
    join public.ordenes_compra o on o.id = i.orden_id
    where o.empresa_id = p_empresa and o.estado <> 'anulada' and i.producto_id in (select id from candidatos)
      and i.costo_unitario > 0
    union all
    select pp.producto_id, pp.proveedor_id, pp.fecha, pp.moneda, pp.precio, coalesce(nullif(pp.nota, ''), 'Registrado a mano')
    from public.precios_proveedor pp
    where pp.empresa_id = p_empresa and pp.producto_id in (select id from candidatos)
  ),
  ordenado as (
    select h.*, row_number() over (partition by h.producto_id, h.proveedor_id order by h.fecha desc) as n,
           count(*) over (partition by h.producto_id, h.proveedor_id) as veces
    from historial h
  ),
  resumen as (
    select u.producto_id, u.proveedor_id, u.fecha, u.moneda, u.precio, u.referencia, u.veces,
           (select a.precio from ordenado a where a.producto_id = u.producto_id and a.proveedor_id = u.proveedor_id and a.n = 2) as anterior
    from ordenado u where u.n = 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'productoId', c.id, 'producto', c.nombre, 'unidad', c.unidad, 'marca', c.marca,
           'proveedorId', r.proveedor_id, 'proveedor', t.razon_social, 'telefono', t.telefono, 'contacto', t.contacto,
           'fecha', r.fecha, 'moneda', r.moneda, 'precio', r.precio, 'anterior', r.anterior,
           'veces', r.veces, 'referencia', r.referencia)
         order by c.parecido desc, r.fecha desc), '[]'::jsonb)
    into v_compras
  from candidatos c
  join resumen r on r.producto_id = c.id
  join public.terceros t on t.id = r.proveedor_id;

  if public.fin_tiene_alguna(p_empresa, '{ventas}') then
    with lineas as (
      select l ->> 'descripcion' as descripcion, l ->> 'unidad' as unidad, (l ->> 'precio')::numeric as precio,
             c.moneda, c.fecha, c.numero, c.estado,
             extensions.similarity(lower(l ->> 'descripcion'), v_texto) as parecido
      from (select * from public.ope_cotizaciones q where q.empresa_id = p_empresa order by q.fecha desc limit 300) c,
           lateral public._ope_lineas_cot(c.datos) l
      where coalesce((l ->> 'precio')::numeric, 0) > 0
        and (lower(l ->> 'descripcion') operator(extensions.%) v_texto or lower(l ->> 'descripcion') like '%' || v_texto || '%')
    )
    select coalesce(jsonb_agg(x order by (x ->> 'parecido')::numeric desc, x ->> 'fecha' desc), '[]'::jsonb) into v_ventas
    from (
      select jsonb_build_object('descripcion', descripcion, 'unidad', unidad, 'precio', precio, 'moneda', moneda,
                                'fecha', fecha, 'cotizacion', numero, 'aprobada', estado = 'aprobada', 'parecido', parecido) as x
      from lineas order by parecido desc, fecha desc limit 5
    ) v;
  end if;

  return jsonb_build_object('compras', v_compras, 'ventas', v_ventas);
end;
$$;
