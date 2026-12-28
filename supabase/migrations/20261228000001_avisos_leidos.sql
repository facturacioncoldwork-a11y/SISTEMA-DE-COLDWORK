-- =====================================================================
-- COLDWORK ERP · Avisos leídos de la campana de Logística
-- ---------------------------------------------------------------------
-- Los avisos se calculan con los datos de siempre (stock, órdenes,
-- llegadas, guías y rendiciones); aquí solo se guarda cuáles ya leyó cada
-- persona, para que valga en todos sus equipos.
-- Tabla nueva: no modifica ni borra datos existentes.
-- Seguridad: cada quien ve y cambia únicamente lo suyo.
-- =====================================================================

create table public.avisos_leidos (
  empresa_id  uuid not null references public.empresas (id) on delete cascade,
  usuario_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  aviso       text not null check (length(aviso) between 1 and 200),
  leido_en    timestamptz not null default now(),
  primary key (empresa_id, usuario_id, aviso)
);
create index avisos_leidos_usuario_idx on public.avisos_leidos (usuario_id);

alter table public.avisos_leidos enable row level security;

create policy avisos_leidos_ver on public.avisos_leidos for select to authenticated
  using (usuario_id = (select auth.uid()) and public.es_miembro(empresa_id));
create policy avisos_leidos_marcar on public.avisos_leidos for insert to authenticated
  with check (usuario_id = (select auth.uid()) and public.es_miembro(empresa_id));
create policy avisos_leidos_desmarcar on public.avisos_leidos for delete to authenticated
  using (usuario_id = (select auth.uid()) and public.es_miembro(empresa_id));

revoke all on public.avisos_leidos from public, anon, authenticated;
grant select, insert, delete on public.avisos_leidos to authenticated;
