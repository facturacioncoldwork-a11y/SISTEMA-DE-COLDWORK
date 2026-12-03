import type { OrdenTrabajo } from '../models/ordenes.model';
import { ATS } from '../data/catalogos';
import { ahoraLocal, atsCompleto, avance, esMia, etiquetaFecha, faltaPara, hoy, informeVacio, normalizar, ordenar } from './ordenes';

function orden(p: Partial<OrdenTrabajo> = {}): OrdenTrabajo {
  return {
    id: crypto.randomUUID(),
    numero: 'OT-000001',
    clienteId: 'c',
    equipoId: 'e',
    tipo: 'preventivo',
    prioridad: 'media',
    tecnicos: ['yo'],
    fecha: '2026-12-03',
    hora: '09:00',
    descripcion: '',
    estado: 'programada',
    informe: informeVacio(),
    version: 1,
    ...p,
  };
}

const atsLleno = () => Object.fromEntries(ATS.map((a) => [a.clave, true]));

describe('fechas', () => {
  it('hoy y ahoraLocal usan la hora LOCAL del celular, no UTC', () => {
    const d = new Date(2026, 11, 3, 21, 7); // 3 dic, 21:07 local
    expect(hoy(d)).toBe('2026-12-03');
    expect(ahoraLocal(d)).toBe('2026-12-03T21:07');
  });

  it('etiquetaFecha: hoy, mañana, atrasada y fecha corta', () => {
    expect(etiquetaFecha({ fecha: '2026-12-03', estado: 'programada' }, '2026-12-03')).toBe('Hoy');
    expect(etiquetaFecha({ fecha: '2026-12-04', estado: 'programada' }, '2026-12-03')).toBe('Mañana');
    expect(etiquetaFecha({ fecha: '2026-12-01', estado: 'en_curso' }, '2026-12-03')).toBe('Atrasada');
    expect(etiquetaFecha({ fecha: '2026-12-01', estado: 'cerrada' }, '2026-12-03')).toBe('01/12/2026');
    expect(etiquetaFecha({ fecha: '2027-01-01', estado: 'programada' }, '2026-12-31')).toBe('Mañana');
  });
});

describe('órdenes del técnico', () => {
  it('esMia: solo si está entre los técnicos asignados', () => {
    expect(esMia(orden({ tecnicos: ['a', 'yo'] }), 'yo')).toBe(true);
    expect(esMia(orden({ tecnicos: ['a'] }), 'yo')).toBe(false);
    expect(esMia(orden(), null)).toBe(false);
  });

  it('ordenar: en curso y por firmar primero, luego por fecha y hora', () => {
    const l = ordenar([
      orden({ numero: 'prog-tarde', fecha: '2026-12-05' }),
      orden({ numero: 'cerrada', estado: 'cerrada', fecha: '2026-12-01' }),
      orden({ numero: 'firmar', estado: 'por_firmar' }),
      orden({ numero: 'curso', estado: 'en_curso' }),
      orden({ numero: 'prog-temprano', fecha: '2026-12-02', hora: '15:00' }),
    ]);
    expect(l.map((o) => o.numero)).toEqual(['curso', 'firmar', 'prog-temprano', 'prog-tarde', 'cerrada']);
  });

  it('normalizar completa un informe a medias y conserva las mediciones guardadas', () => {
    const o = normalizar({ ...orden(), informe: { trabajos: 'x', mediciones: [{ clave: 'voltaje', valor: 220 }] } as never, tecnicos: undefined as never });
    expect(o.tecnicos).toEqual([]);
    expect(o.informe.fotos).toEqual([]);
    expect(o.informe.trabajos).toBe('x');
    expect(o.informe.mediciones).toHaveLength(6);
    expect(o.informe.mediciones.find((m) => m.clave === 'voltaje')?.valor).toBe(220);
  });
});

describe('reglas del informe (mismas que la web y la base)', () => {
  it('no se empieza sin el ATS completo', () => {
    const i = informeVacio();
    expect(faltaPara('empezar', i)).toMatch(/ATS/);
    i.ats = atsLleno();
    expect(atsCompleto(i)).toBe(true);
    expect(faltaPara('empezar', i)).toBeNull();
  });

  it('no se termina sin trabajos ni sin decir si queda operativo', () => {
    const i = informeVacio();
    expect(faltaPara('terminar', i)).toMatch(/trabajo/);
    i.trabajos = 'Cambio de filtro';
    expect(faltaPara('terminar', i)).toMatch(/operativo/);
    i.equipoOperativo = false;
    expect(faltaPara('terminar', i)).toBeNull();
  });

  it('no se cierra sin firma y nombre', () => {
    const i = informeVacio();
    expect(faltaPara('cerrar', i)).toMatch(/firma/);
    i.firmaCliente = 'data:image/png;base64,xx';
    i.firmaNombre = '  ';
    expect(faltaPara('cerrar', i)).toMatch(/nombre/);
    i.firmaNombre = 'Ana Pérez';
    expect(faltaPara('cerrar', i)).toBeNull();
  });

  it('avance va de 0 a 100', () => {
    const i = informeVacio();
    expect(avance(i)).toBe(0);
    Object.assign(i, {
      ats: atsLleno(),
      diagnostico: 'd',
      trabajos: 't',
      equipoOperativo: true,
      firmaCliente: 'f',
      firmaNombre: 'n',
      fotos: [{ id: '1', etapa: 'antes', url: 'u', nota: '' }],
    });
    i.mediciones[0].valor = 0;
    expect(avance(i)).toBe(100);
  });
});
