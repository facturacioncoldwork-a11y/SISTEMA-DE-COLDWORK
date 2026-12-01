-- precios_sugeridos ajusta el umbral de parecido (set_config local): no puede ser STABLE.
alter function public.precios_sugeridos(uuid, text) volatile;
