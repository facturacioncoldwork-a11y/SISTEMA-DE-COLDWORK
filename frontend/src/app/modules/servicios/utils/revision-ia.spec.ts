import type { OrdenTrabajo } from '../models/servicios.model';
import { compararInforme, proponerMediciones, vigente } from './revision-ia';
import { comprobarPagina, validarPdf } from './pdf-imagenes';

describe('Revisión de datos técnicos', () => {
  const mediciones = [{ clave: 'amperaje', valor: 18.6 }];
  const orden = { id: 'orden-1', estado: 'en_curso', informe: { mediciones, anexos: [{ id: 'a' }] } } as OrdenTrabajo;
  const cambios = { mediciones: proponerMediciones(mediciones, [{ clave: 'amperaje', valor: 19.2 }]) };
  const revision = { orden, cambios, anexoId: 'a' };

  it('muestra ambos valores y conserva la lectura original al preparar la propuesta', () => {
    expect(compararInforme(revision)[0]).toMatchObject({ antes: '18.6 A', despues: '19.2 A' });
    expect(orden.informe.mediciones[0].valor).toBe(18.6);
    expect(vigente(revision, orden)).toBe(true);
    expect(proponerMediciones(mediciones, [{ clave: 'amperaje', valor: null }])).toEqual(mediciones);
  });

  it('descarta propuestas obsoletas o de una orden cerrada', () => {
    expect(vigente(revision, { ...orden, id: 'otra' })).toBe(false);
    expect(vigente(revision, { ...orden, estado: 'cerrada' })).toBe(false);
    expect(vigente(revision, { ...orden, informe: { ...orden.informe, anexos: [] } })).toBe(false);
    expect(vigente(revision, { ...orden, informe: { ...orden.informe, ...cambios } })).toBe(false);
  });

  it('rechaza dimensiones imposibles y archivos fuera de límite antes de procesar', async () => {
    expect(() => comprobarPagina(595, 842)).not.toThrow();
    expect(() => comprobarPagina(4000, 4000)).toThrow();
    expect(() => comprobarPagina(NaN, 600)).toThrow();
    await expect(validarPdf(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'informe.pdf'))).rejects.toThrow('2 MiB');
  });
});
