-- =====================================================================
-- COLDWORK ERP · Migración 0022 · Memoria de precios de proveedores
-- ---------------------------------------------------------------------
-- La app "recuerda" lo que cotizó cada proveedor para sugerirlo después:
--  · Cada orden de compra ya guarda proveedor, fecha, moneda y precio de
--    cada producto: eso es el historial principal (no se duplica).
--  · precios_proveedor guarda además los precios que llegan sin orden de
--    compra (una llamada, un WhatsApp): se registran a mano.
--  · precios_sugeridos(texto) busca por parecido (pg_trgm) y devuelve, por
--    producto y proveedor, el último precio, el anterior (¿subió?), cuántas
--    veces se le compró y el teléfono para llamar. Si quien busca es de
--    Ventas, también el último precio al que se le vendió al cliente.
-- Seguridad: solo Logística o Ventas (dueño/admin ven todo). Escritura por
-- función. Velocidad: índices trigram y por (empresa, producto, fecha).
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

create index if not exists productos_nombre_trgm_idx
  on public.productos using gin (nombre extensions.gin_trgm_ops);
create index if not exists oc_items_producto_idx on public.ordenes_compra_items (producto_id);

create table public.precios_proveedor (
  id            bigint generated always as identity primary key,
  empresa_id    uuid not null references public.empresas (id) on delete cascade,
  producto_id   uuid not null references public.productos (id) on delete cascade,
  proveedor_id  uuid not null references public.terceros (id) on delete cascade,
  fecha         date not null default (now() at time zone 'America/Lima')::date,
  moneda        text not null check (moneda in ('PEN', 'USD')),
  precio        numeric(14, 4) not null check (precio > 0),
  nota          text not null default '' check (length(nota) <= 200),
  creado_por    uuid references auth.users (id) on delete set null,
  creado_en     timestamptz not null default now()
);
create index precios_proveedor_idx on public.precios_proveedor (empresa_id, producto_id, fecha desc);

alter table public.precios_proveedor enable row level security;
create policy precios_proveedor_ver on public.precios_proveedor for select to authenticated
  using (public.fin_tiene_alguna(empresa_id, '{logistica,ventas}'));
revoke all on public.precios_proveedor from public, anon, authenticated;
grant select on public.precios_proveedor to authenticated;

/** Precio que dio un proveedor sin orden de compra (llamada, WhatsApp). Queda en el historial. */
create or replace function public.registrar_precio_proveedor(p_empresa uuid, p_datos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_producto uuid := (p_datos ->> 'productoId')::uuid;
  v_proveedor uuid := (p_datos ->> 'proveedorId')::uuid;
begin
  if not public.fin_tiene_alguna(p_empresa, '{logistica,ventas}') then
    raise exception 'Solo Logística o Ventas registran precios' using errcode = '42501';
  end if;
  if not exists (select 1 from public.productos p where p.id = v_producto and p.empresa_id = p_empresa) then
    raise exception 'El producto no es de la empresa' using errcode = '42501';
  end if;
  if not exists (select 1 from public.terceros t where t.id = v_proveedor and t.empresa_id = p_empresa) then
    raise exception 'El proveedor no es de la empresa' using errcode = '42501';
  end if;
  insert into public.precios_proveedor (empresa_id, producto_id, proveedor_id, fecha, moneda, precio, nota, creado_por)
  values (
    p_empresa, v_producto, v_proveedor,
    least(coalesce((p_datos ->> 'fecha')::date, (now() at time zone 'America/Lima')::date), (now() at time zone 'America/Lima')::date),
    p_datos ->> 'moneda',
    (p_datos ->> 'precio')::numeric,
    left(trim(coalesce(p_datos ->> 'nota', '')), 200),
    (select auth.uid())
  );
end;
$$;

/**
 * Sugerencias de precio para un texto (ej. "unidad condensadora 12hp").
 * Devuelve { compras: [...], ventas: [...] }.
 */
create or replace function public.precios_sugeridos(p_empresa uuid, p_texto text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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

  -- Compras: historial de órdenes de compra + precios registrados a mano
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

  -- Ventas: a cuánto se cotizó antes al cliente (solo para quien ve Ventas)
  if public.fin_tiene_alguna(p_empresa, '{ventas}') then
    with lineas as (
      select l ->> 'descripcion' as descripcion, l ->> 'unidad' as unidad, (l ->> 'precio')::numeric as precio,
             c.moneda, c.fecha, c.numero, c.estado,
             extensions.similarity(lower(l ->> 'descripcion'), v_texto) as parecido
      from (select * from public.ope_cotizaciones q where q.empresa_id = p_empresa order by q.fecha desc limit 300) c,
           jsonb_array_elements(c.datos -> 'secciones') s,
           jsonb_array_elements(s -> 'lineas') l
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

/** Historial completo de un producto (para la pantalla Precios de Logística). */
create or replace function public.historial_precios(p_empresa uuid, p_producto uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.fin_tiene_alguna(p_empresa, '{logistica,ventas}') then '[]'::jsonb else coalesce((
    select jsonb_agg(h order by h ->> 'fecha' desc)
    from (
      select jsonb_build_object('fecha', o.fecha, 'proveedor', t.razon_social, 'telefono', t.telefono, 'moneda', o.moneda,
                                'precio', i.costo_unitario, 'origen', 'Orden ' || o.numero) as h
      from public.ordenes_compra_items i
      join public.ordenes_compra o on o.id = i.orden_id
      join public.terceros t on t.id = o.proveedor_id
      where o.empresa_id = p_empresa and i.producto_id = p_producto and o.estado <> 'anulada' and i.costo_unitario > 0
      union all
      select jsonb_build_object('fecha', pp.fecha, 'proveedor', t.razon_social, 'telefono', t.telefono, 'moneda', pp.moneda,
                                'precio', pp.precio, 'origen', coalesce(nullif(pp.nota, ''), 'Registrado a mano'))
      from public.precios_proveedor pp
      join public.terceros t on t.id = pp.proveedor_id
      where pp.empresa_id = p_empresa and pp.producto_id = p_producto
      limit 500
    ) x
  ), '[]'::jsonb) end;
$$;

revoke all on function public.registrar_precio_proveedor(uuid, jsonb), public.precios_sugeridos(uuid, text),
  public.historial_precios(uuid, uuid) from public, anon, authenticated;
grant execute on function public.registrar_precio_proveedor(uuid, jsonb), public.precios_sugeridos(uuid, text),
  public.historial_precios(uuid, uuid) to authenticated;
