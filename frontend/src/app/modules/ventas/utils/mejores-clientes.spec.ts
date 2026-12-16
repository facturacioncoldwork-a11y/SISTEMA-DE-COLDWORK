import { describe, expect, it } from 'vitest';
import type { Comprobante, Pendiente } from '../../finanzas/models/finanzas.model';
import { mejoresClientes } from './mejores-clientes';

const venta = (terceroId: string, baseGravada: number, extra: Partial<Comprobante> = {}): Comprobante => ({
  id: `${terceroId}-${baseGravada}`, operacion: 'venta', terceroId, terceroNombre: terceroId, terceroTipoDocumento: 'RUC', terceroDocumento: '',
  tipoDoc: '01', serie: 'F001', numero: '1', fechaEmision: '2026-12-01', fechaVencimiento: '2026-12-31', moneda: 'PEN', baseGravada, noGravada: 0,
  igv: baseGravada * 0.18, total: baseGravada * 1.18, retencionRenta: 0, detraccionPorcentaje: 0, detraccionMonto: 0, cuentaContable: '7041',
  estado: 'registrado', pagado: 0, notasCredito: 0, pendiente: 0, creadoEn: '', ...extra,
});
const deuda = (terceroId: string, pendiente: number, diasVencido: number, extra: Partial<Pendiente> = {}): Pendiente => ({
  ...venta(terceroId, pendiente), pendiente, diasVencido, tramo: 'por_vencer', ...extra,
});

describe('mejores clientes', () => {
  it('suma sin IGV, resta notas de crédito, ignora anulados y convierte dólares', () => {
    const r = mejoresClientes(
      [
        venta('A', 1000),
        venta('A', 200, { tipoDoc: '07' }),
        venta('B', 500, { moneda: 'USD', tipoCambio: 3.5, fechaEmision: '2026-12-10' }),
        venta('C', 9999, { estado: 'anulado' }),
      ],
      [],
    );
    expect(r.clientes.map((c) => [c.nombre, c.comprado, c.compras, c.puesto])).toEqual([['B', 1750, 1, 1], ['A', 800, 1, 2]]);
    expect(r.total).toBe(2550);
  });

  it('un comprobante en dólares sin tipo de cambio no se suma: se avisa', () => {
    const r = mejoresClientes([venta('A', 100, { moneda: 'USD' })], []);
    expect(r).toMatchObject({ clientes: [], sinCambio: 1 });
  });

  it('clasifica por cuánto aportan a la venta (80/15/5)', () => {
    const r = mejoresClientes([venta('A', 70), venta('B', 15), venta('C', 12), venta('D', 3)], []);
    expect(r.clientes.map((c) => c.categoria)).toEqual(['principal', 'principal', 'importante', 'ocasional']);
  });

  it('con un solo cliente, es principal', () => {
    expect(mejoresClientes([venta('A', 10)], []).clientes[0]).toMatchObject({ categoria: 'principal', parte: 100 });
  });

  it('muestra lo que debe y lo vencido, aunque la deuda sea de otro periodo', () => {
    const r = mejoresClientes([venta('A', 100)], [deuda('A', 300, -5), deuda('A', 50, 40), deuda('B', 900, 10)]);
    expect(r.clientes).toHaveLength(1);
    expect(r.clientes[0]).toMatchObject({ debe: 350, vencido: 50, diasAtraso: 40 });
  });

  it('una venta devuelta por completo no deja al cliente en la lista', () => {
    expect(mejoresClientes([venta('A', 100), venta('A', 100, { tipoDoc: '07' })], []).clientes).toEqual([]);
  });
});
