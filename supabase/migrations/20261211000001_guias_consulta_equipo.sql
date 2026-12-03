-- Guías de remisión: las consulta todo el equipo activo de la empresa (trabajadores y contadores).
-- Preparar, emitir, consultar a SUNAT y registrar bajas sigue siendo solo del área de Logística
-- (y dueño/admin): esas funciones no cambian. La conexión con SUNAT tampoco se abre.

drop policy if exists gre_guias_ver on public.gre_guias;
create policy gre_guias_ver on public.gre_guias for select to authenticated
  using (public.es_miembro(empresa_id));
