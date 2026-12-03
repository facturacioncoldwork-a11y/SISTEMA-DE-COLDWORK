import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { EmpresaActualService } from '../empresa/empresa-actual.service';
import { AuthService } from './auth.service';

/** Solo con sesión; si no, al login. */
export const conSesion: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.esperar();
  return auth.logueado() ? true : router.parseUrl('/login');
};

/** El login solo sin sesión; con sesión, directo a las órdenes. */
export const sinSesion: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.esperar();
  return auth.logueado() ? router.parseUrl('/app/ordenes') : true;
};

/** Con empresa elegida (la mayoría de técnicos tiene una sola y entra directo). */
export const conEmpresa: CanActivateFn = async () => {
  const empresa = inject(EmpresaActualService);
  const router = inject(Router);
  try {
    const lista = await empresa.asegurar();
    if (!lista.length) return router.parseUrl('/sin-empresa');
    if (lista.length > 1 && !lista.some((e) => e.id === empresa.ultimaElegida())) return router.parseUrl('/empresa');
    return true;
  } catch {
    // Sin conexión y sin nada guardado: se deja pasar y cada pantalla muestra el aviso
    return true;
  }
};
