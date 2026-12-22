import type { Medicion } from '../models/servicios.model';

/**
 * Parámetros de operación que se calculan SOLOS a partir de las mediciones que toma el técnico.
 * El técnico ingresa presiones/temperaturas y aquí salen los cálculos rápidos; en el informe
 * aparecen ya resueltos y luego se pueden editar a mano. No inventan datos: si faltan valores, no salen.
 */

export interface ParametroCalculado {
  nombre: string;
  /** Valor ya formateado con su unidad. */
  valor: string;
  /** Cómo se obtuvo (fórmula con los números usados). */
  detalle: string;
}

/** Presión atmosférica aproximada (psi) a baja altura, p. ej. Ica / costa. */
export const PATM_PSI = 14.5;

const valor = (ms: Medicion[], clave: string): number | null => {
  const m = ms.find((x) => x.clave === clave);
  return m && m.valor !== null && Number.isFinite(m.valor) ? m.valor : null;
};

export function calcularParametros(mediciones: Medicion[], patm = PATM_PSI): ParametroCalculado[] {
  const out: ParametroCalculado[] = [];

  // Relación de compresión = presión de alta absoluta / presión de baja absoluta
  const pAlta = valor(mediciones, 'presionAlta');
  const pBaja = valor(mediciones, 'presionBaja');
  if (pAlta !== null && pBaja !== null && pBaja + patm > 0) {
    const rc = (pAlta + patm) / (pBaja + patm);
    out.push({
      nombre: 'Relación de compresión',
      valor: `${rc.toFixed(2)} : 1`,
      detalle: `(${pAlta} + ${patm}) ÷ (${pBaja} + ${patm}) psia`,
    });
  }

  // Salto térmico = temperatura ambiente − temperatura de cámara
  const tCam = valor(mediciones, 'tempCamara');
  const tAmb = valor(mediciones, 'tempAmbiente');
  if (tCam !== null && tAmb !== null) {
    out.push({
      nombre: 'Salto térmico (ambiente − cámara)',
      valor: `${(tAmb - tCam).toFixed(1)} °C`,
      detalle: `${tAmb} °C − ${tCam} °C`,
    });
  }

  // Potencia aparente aproximada del compresor (monofásico): S = V × I
  const amp = valor(mediciones, 'amperaje');
  const volt = valor(mediciones, 'voltaje');
  if (amp !== null && volt !== null && amp > 0 && volt > 0) {
    out.push({
      nombre: 'Potencia aparente del compresor (aprox.)',
      valor: `${(volt * amp).toFixed(0)} VA`,
      detalle: `${volt} V × ${amp} A`,
    });
  }

  return out;
}
