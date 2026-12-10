/**
 * Las cotizaciones se abren desde dos módulos con las mismas pantallas:
 * Servicios y proyectos (/proyectos) y Ventas (/ventas). Cada uno vuelve a su propia lista.
 */
export function baseCotizaciones(url: string): string {
  return url.startsWith('/ventas') ? '/ventas/cotizaciones' : '/proyectos/cotizaciones';
}
