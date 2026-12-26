-- Aprovisionar primero en Supabase Vault el secreto coldwork_ia_servidor
-- y fijar el mismo valor aleatorio (>= 32 caracteres) en IA_TOKEN_SERVIDOR
-- del backend. Es independiente de la clave que cifra las credenciales.
-- El backend conserva el JWT del usuario para comprobar empresa y área.
revoke execute on function public.ia_credenciales(uuid) from public, anon, authenticated;

create or replace function public.ia_credenciales_servidor(p_empresa uuid, p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.fin_tiene_alguna(p_empresa, '{tecnica}') is not true then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  if p_token is null or length(p_token) not between 32 and 256 or not exists (
    select 1 from vault.decrypted_secrets s
    where s.name = 'coldwork_ia_servidor'
      and extensions.digest(s.decrypted_secret, 'sha256') = extensions.digest(p_token, 'sha256')
  ) then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;
  return public.ia_credenciales(p_empresa);
end;
$$;

revoke execute on function public.ia_credenciales_servidor(uuid, text) from public, anon;
grant execute on function public.ia_credenciales_servidor(uuid, text) to authenticated;
