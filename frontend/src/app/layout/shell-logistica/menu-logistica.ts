import { MENU, type GrupoMenu } from '../shell/menu';

/** Orden de "Almacén y logística" en la vista nueva. El panel ya es el Inicio. */
const SIN_PANEL = '/logistica';
const PRECIOS = { etiqueta: 'Precios', icono: 'pi pi-tags', ruta: '/logistica/precios', area: 'logistica' as const };

/**
 * Menú de la vista de Logística: el mismo del sistema (una sola lista, ver shell/menu.ts),
 * sin el panel de almacén, que ahora es el Inicio, y con Precios, que antes era una pestaña.
 */
export const MENU_LOGISTICA: GrupoMenu[] = MENU.map((g) => {
  if (!g.items.some((i) => i.ruta === SIN_PANEL)) return g;
  const items = g.items.filter((i) => i.ruta !== SIN_PANEL);
  const tras = items.findIndex((i) => i.ruta === '/logistica/proveedores') + 1;
  return { ...g, items: [...items.slice(0, tras), PRECIOS, ...items.slice(tras)] };
});
