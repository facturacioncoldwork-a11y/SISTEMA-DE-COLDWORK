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

/** Quita etiquetas de fase (L1/L2/L3) para no confundir el "1/2/3" con un número del valor. */
const sinFases = (txt: string): string => (txt || '').replace(/\bL\s*[123]\b\s*[:=]?/gi, ' ');

/** Todos los números de un texto, admitiendo coma o punto decimal y signo. */
const numeros = (txt: string): number[] => {
  const m = sinFases(txt).match(/-?\d+(?:[.,]\d+)?/g);
  return m ? m.map((s) => parseFloat(s.replace(',', '.'))).filter((n) => Number.isFinite(n)) : [];
};

/**
 * Evalúa si el valor medido está dentro del rango ideal de fábrica.
 * - Rango ideal con dos números ("180 PSI - 250 PSI", "4 k - 7 K") → dentro si el/los valor(es) caen entre el mínimo y el máximo.
 * - Rango ideal con un solo número ("Corr. N 90A", "Corr. N 4.5A") → se toma como máximo nominal (dentro si el/los valor(es) ≤ nominal).
 * - Valor con varias fases ("L1: 68A L2: 69A L3: 67A") → debe cumplir en TODAS las fases.
 * - Si no hay números suficientes (p. ej. "Corr. N", "---", "--") devuelve '' y se deja en blanco para llenar a mano.
 */
export function evaluarRango(ideal: string, medido: string): '' | 'DENTRO DE RANGO' | 'FUERA DE RANGO' {
  const ri = numeros(ideal);
  const rv = numeros(medido);
  if (ri.length === 0 || rv.length === 0) return '';
  const min = Math.min(...ri);
  const max = Math.max(...ri);
  const dentro = ri.length >= 2 ? rv.every((v) => v >= min && v <= max) : rv.every((v) => v <= min);
  return dentro ? 'DENTRO DE RANGO' : 'FUERA DE RANGO';
}
