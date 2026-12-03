import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import { esSinConexion, mensajeError } from './errores';

const http = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

describe('errores de la API', () => {
  it('sin red o servidor despertando: se reintenta luego', () => {
    expect(esSinConexion(http(0))).toBe(true);
    expect(esSinConexion(http(503))).toBe(true);
    expect(esSinConexion(new TimeoutError())).toBe(true);
    expect(mensajeError(http(0))).toMatch(/Sin conexión/);
  });

  it('rechazo del servidor: se muestra su mensaje y NO se reintenta', () => {
    const e = http(409, { message: 'Alguien más cambió esta orden. Recarga para ver los cambios.' });
    expect(esSinConexion(e)).toBe(false);
    expect(mensajeError(e)).toMatch(/Alguien más/);
    expect(mensajeError(http(400, { message: ['a', 'b'] }))).toBe('a · b');
    expect(mensajeError(http(500))).toBe('No se pudo completar la acción.');
  });
});
