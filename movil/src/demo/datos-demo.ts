/** Datos inventados del modo demo (no son clientes reales). */
import type { Cliente, Equipo, Mensaje, OrdenTrabajo, Persona } from '../app/modules/ordenes/models/ordenes.model';
import { hoy, informeVacio } from '../app/modules/ordenes/utils/ordenes';

export const YO = '00000000-0000-4000-8000-00000000d001';
export const OTRO = '00000000-0000-4000-8000-00000000d002';
export const EMPRESA = '00000000-0000-4000-8000-00000000e001';

export const USUARIO_DEMO = {
  id: YO,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'tecnico@demo.coldwork',
  user_metadata: { nombre: 'Luis Quispe' },
  app_metadata: { provider: 'email' },
  created_at: '2026-01-01T00:00:00Z',
};

function dia(desplazamiento: number): string {
  const d = new Date();
  d.setDate(d.getDate() + desplazamiento);
  return hoy(d);
}

export function semilla() {
  const clientes: (Cliente & { esCliente: boolean })[] = [
    { id: 'c1', razonSocial: 'Frigorífico Demo del Pacífico S.A.', numeroDocumento: '20000000001', esCliente: true, contacto: 'Ana Pérez', telefono: '900 000 001', direccion: 'Av. Néstor Gambetta 1200, Callao' },
    { id: 'c2', razonSocial: 'Lácteos Demo Andinos S.A.C.', numeroDocumento: '20000000002', esCliente: true, contacto: 'Carlos Rojas', telefono: '900 000 002', direccion: 'Av. Nicolás Ayllón 4500, Ate' },
    { id: 'c3', razonSocial: 'Supermercado Demo Norte S.A.', numeroDocumento: '20000000003', esCliente: true, direccion: 'Av. Túpac Amaru 3800, Comas' },
  ];
  const equipos: Equipo[] = [
    { id: 'e1', clienteId: 'c1', codigo: 'CF-01', tipo: 'Cámara frigorífica', marca: 'Bitzer', modelo: '4FES-5Y', serie: 'BZ88231', refrigerante: 'R-404A', capacidad: '5 HP', ubicacion: 'Almacén 2, Callao' },
    { id: 'e2', clienteId: 'c2', codigo: 'CH-03', tipo: 'Chiller', marca: 'Carrier', modelo: '30RB', serie: 'CA1200', refrigerante: 'R-410A', capacidad: '60 TR', ubicacion: 'Planta Ate' },
    { id: 'e3', clienteId: 'c3', codigo: 'VT-07', tipo: 'Vitrina refrigerada', marca: 'Imbera', modelo: 'VR-17', serie: 'IM5521', refrigerante: 'R-290', capacidad: '1/2 HP', ubicacion: 'Pasillo de lácteos' },
  ];
  const base = informeVacio();
  const ordenes: OrdenTrabajo[] = [
    { id: '00000000-0000-4000-8000-0000000000a1', numero: 'OT-000012', clienteId: 'c1', equipoId: 'e1', tipo: 'preventivo', prioridad: 'media', tecnicos: [YO, OTRO], fecha: dia(0), hora: '09:00', descripcion: 'Mantenimiento trimestral de la cámara de congelados. Revisar presiones y limpiar condensador.', estado: 'programada', informe: { ...base }, version: 1 },
    {
      id: '00000000-0000-4000-8000-0000000000a2', numero: 'OT-000011', clienteId: 'c2', equipoId: 'e2', tipo: 'emergencia', prioridad: 'urgente', tecnicos: [YO], fecha: dia(0), hora: '14:30',
      descripcion: 'El chiller no enfría; alarma de alta presión.', estado: 'en_curso',
      informe: { ...base, ats: { epp: true, sctr: true, loto: true, area: true, herramientas: true, altura: true, gas: true }, inicio: `${dia(0)}T14:42`, diagnostico: 'Condensador obstruido; ventilador 2 no arranca.', mediciones: base.mediciones.map((m) => (m.clave === 'presionAlta' ? { ...m, valor: 410 } : m)) },
      version: 3,
    },
    { id: '00000000-0000-4000-8000-0000000000a3', numero: 'OT-000013', clienteId: 'c3', equipoId: 'e3', tipo: 'correctivo', prioridad: 'alta', tecnicos: [YO], fecha: dia(1), hora: '10:00', descripcion: 'La vitrina no baja de 9 °C.', estado: 'programada', informe: { ...base }, version: 1 },
    { id: '00000000-0000-4000-8000-0000000000a4', numero: 'OT-000009', clienteId: 'c1', equipoId: 'e1', tipo: 'inspeccion', prioridad: 'baja', tecnicos: [YO], fecha: dia(-2), hora: '08:30', descripcion: 'Inspección anual.', estado: 'cerrada', informe: { ...base, trabajos: 'Inspección sin observaciones.', equipoOperativo: true, firmaNombre: 'Ana Pérez' }, informeNumero: `0015-${new Date().getFullYear()}`, version: 5 },
    { id: '00000000-0000-4000-8000-0000000000a5', numero: 'OT-000010', clienteId: 'c2', equipoId: 'e2', tipo: 'preventivo', prioridad: 'media', tecnicos: [OTRO], fecha: dia(0), hora: '11:00', descripcion: 'Asignada a otro técnico: no debe salir en "Mis órdenes".', estado: 'programada', informe: { ...base }, version: 1 },
  ];
  const personas: Persona[] = [
    { usuarioId: YO, nombre: 'Luis Quispe' },
    { usuarioId: OTRO, nombre: 'Jorge Ramos' },
  ];
  const mensajes: Record<string, Mensaje[]> = {
    '00000000-0000-4000-8000-0000000000a1': [{ autorId: OTRO, autor: 'Jorge Ramos', texto: 'Llevo el filtro secador 3/8 y la bomba de vacío.', hora: '08:10' }],
    '00000000-0000-4000-8000-0000000000a2': [{ autorId: 'oficina', autor: 'Oficina', texto: 'El cliente pide el informe hoy mismo.', hora: '13:55' }],
  };
  return { clientes, equipos, ordenes, personas, mensajes };
}
