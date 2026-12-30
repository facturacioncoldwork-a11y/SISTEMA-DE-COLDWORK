/**
 * Áreas de trabajo a las que el dueño da acceso (igual al enum `area_empresa` de Postgres).
 * Un miembro puede tener varias. Dueño y admin entran a todas.
 */
export enum Area {
  Administracion = 'administracion',
  Contabilidad = 'contabilidad',
  Finanzas = 'finanzas',
  /** Solo caja y bancos: saldos y registrar cobros, pagos, ingresos/egresos y transferencias. */
  Caja = 'caja',
  Ventas = 'ventas',
  /** Vendedor: solo cotiza y vende; no coordina ni ve costos. */
  Comercial = 'comercial',
  Logistica = 'logistica',
  Tecnica = 'tecnica',
  Personal = 'personal',
  /** Solo trabajar/revisar guias de remision, sin ser de Logistica. */
  Guias = 'guias',
  /** Solo ver ordenes (compra y servicio), sin editarlas. */
  Ordenes = 'ordenes',
}
