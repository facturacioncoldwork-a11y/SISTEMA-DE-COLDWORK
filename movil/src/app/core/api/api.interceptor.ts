import type { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { getConfig } from '../config/runtime-config';
import { EmpresaActualService } from '../empresa/empresa-actual.service';
import { SupabaseService } from '../supabase/supabase.service';

/**
 * A toda petición hacia la API NestJS le agrega (igual que la web):
 *  - Authorization: Bearer <token de Supabase> (renovado automáticamente)
 *  - X-Empresa-Id: empresa elegida
 * Las peticiones a otros dominios no se tocan.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(getConfig().apiUrl)) return next(req);
  const supabase = inject(SupabaseService);
  const empresa = inject(EmpresaActualService);

  return from(supabase.auth.getSession()).pipe(
    switchMap(({ data }) => {
      const headers: Record<string, string> = {};
      if (data.session) headers['Authorization'] = `Bearer ${data.session.access_token}`;
      const id = empresa.id();
      if (id && !req.headers.has('X-Empresa-Id')) headers['X-Empresa-Id'] = id;
      return next(req.clone({ setHeaders: headers }));
    }),
  );
};
