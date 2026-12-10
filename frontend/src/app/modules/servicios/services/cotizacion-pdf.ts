import { encajar, logoParaPdf } from '../../../shared/utils/logo-empresa';
import type { CellDef, CellHookData } from 'jspdf-autotable';
import type { jsPDF as JsPdf } from 'jspdf';
import { DOCUMENTO_OC } from '../../logistica/config/documento-oc';
import type { Cotizacion, LineaCot } from '../models/cotizacion.model';
import type { Cliente } from '../models/servicios.model';
import { conDetalle, lineasResumen, subtotalGrupo, subtotalSeccion, totalesCotizacion, totalLinea } from '../utils/cotizacion';

/**
 * PDF de la COTIZACIÓN con el formato de COLD WORK (igual al Excel de la empresa):
 * marco negro, logo a la izquierda y datos de la empresa a la derecha, título centrado,
 * datos del cliente en dos columnas, tabla con encabezado celeste, cada sección con su
 * número (1.0, 2.0…), su título en celeste y su "SUB TOTAL", bloque de INVERSIÓN con IGV,
 * condiciones y notas a la izquierda y las cuentas bancarias a la derecha.
 * Los costos internos NUNCA salen.
 */

const CELESTE: [number, number, number] = [0, 176, 240];
const NEGRO: [number, number, number] = [0, 0, 0];
const ROJO: [number, number, number] = [230, 0, 0];

export interface CuentaPdf {
  banco: string;
  moneda: string;
  numero: string;
  cci: string;
}

export interface DatosCotizacionPdf {
  cotizacion: Cotizacion;
  cliente?: Cliente;
  empresa: { razonSocial: string; ruc: string | null; direccion?: string | null };
  datos: { enviarOrdenA: string; cuentas: CuentaPdf[]; cuentaDetraccion?: { numero: string; cci: string } | null };
}

const fechaPe = (iso: string) => iso.split('-').reverse().join('/');
/** Formato del Excel: 24,500.00 */
const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Cantidades como en el Excel: 2.0 */
const cant = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 3 });

/** Grosor único de todas las líneas de la tabla (parejas, como en el Excel). */
const LINEA = 0.3;

/** Qué es cada fila del cuerpo: título celeste de la sección, partida o subtotal. */
type TipoFila = 'titulo' | 'linea' | 'subtotal';

/**
 * Cuadrícula pareja: las celdas se pintan SIN borde y, al terminar la tabla, se trazan todas
 * las líneas encima con el mismo grosor. Así ningún relleno celeste tapa media línea ni se
 * mezclan grosores en un mismo borde.
 * - Encabezado y celda "Item": recuadro completo.
 * - Demás columnas: líneas verticales continuas; arriba del título y arriba/abajo del subtotal.
 * - En cada hoja se cierra la tabla con una línea abajo (por si se corta entre hojas).
 */
function rejilla(doc: JsPdf) {
  const celdas: { p: number; s: string; f: number; c: number; x: number; y: number; w: number; h: number }[] = [];
  return {
    didDrawCell: (d: CellHookData) => {
      celdas.push({ p: doc.getCurrentPageInfo().pageNumber, s: d.section, f: d.row.index, c: d.column.index, x: d.cell.x, y: d.cell.y, w: d.cell.width, h: d.cell.height });
    },
    trazar: (tipos: TipoFila[]) => {
      const ultima = doc.getCurrentPageInfo().pageNumber;
      doc.setDrawColor(0, 0, 0).setLineWidth(LINEA);
      for (const p of [...new Set(celdas.map((c) => c.p))]) {
        doc.setPage(p);
        const enHoja = celdas.filter((c) => c.p === p);
        for (const c of enHoja) {
          if (c.s !== 'body' || c.c === 0) {
            doc.rect(c.x, c.y, c.w, c.h);
            continue;
          }
          doc.line(c.x, c.y, c.x, c.y + c.h);
          doc.line(c.x + c.w, c.y, c.x + c.w, c.y + c.h);
          const tipo = tipos[c.f];
          if (tipo === 'titulo' || tipo === 'subtotal') doc.line(c.x, c.y, c.x + c.w, c.y);
          if (tipo === 'subtotal') doc.line(c.x, c.y + c.h, c.x + c.w, c.y + c.h);
        }
        const cuerpo = enHoja.filter((c) => c.s === 'body');
        if (cuerpo.length) {
          const abajo = Math.max(...cuerpo.map((c) => c.y + c.h));
          doc.line(Math.min(...cuerpo.map((c) => c.x)), abajo, Math.max(...cuerpo.map((c) => c.x + c.w)), abajo);
        }
      }
      doc.setPage(ultima);
    },
  };
}

export async function descargarCotizacionPdf(d: DatosCotizacionPdf): Promise<void> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const H = 297;
  const M = 13; // margen interior (el marco va a 8 mm del borde)
  const q = d.cotizacion;
  const t = totalesCotizacion(q);
  const mon = q.moneda === 'USD' ? 'US$' : 'S/';
  const finTabla = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const logo = await logoParaPdf();
  const direccion = (d.empresa.direccion || DOCUMENTO_OC.direccion).toUpperCase();

  /**
   * Escribe un texto sin salirse del ancho: baja la letra hasta 6.5 pt y, si aún no entra,
   * lo corta con "…" (un correo o un proyecto largo nunca cruza el marco).
   */
  const textoQueEntre = (texto: string, x: number, yy: number, ancho: number) => {
    let tam = 8.8;
    doc.setFont('helvetica', 'normal').setFontSize(tam);
    while (doc.getTextWidth(texto) > ancho && tam > 6.5) doc.setFontSize((tam -= 0.3));
    let t = texto;
    while (doc.getTextWidth(t) > ancho && t.length > 4) t = `${t.slice(0, -2)}…`;
    doc.text(t, x, yy);
    doc.setFontSize(8.8);
  };

  /** Encabezado de cada hoja (resumen y detalle): logo, empresa, título y datos del cliente. */
  const cabecera = (proyecto: string): number => {
    if (logo) {
      const t = encajar(logo, 64, 20);
      doc.addImage(logo.data, 'PNG', M, 13, t.ancho, t.alto, undefined, 'FAST');
    }
    else doc.setFont('helvetica', 'bold').setFontSize(20).setTextColor(...CELESTE).text('COLD WORK', M, 24);
    doc.setTextColor(...NEGRO).setFont('helvetica', 'bold').setFontSize(9.5);
    let yh = 15;
    for (const l of [d.empresa.razonSocial.toUpperCase(), `RUC: ${d.empresa.ruc ?? DOCUMENTO_OC.ruc}`, ...doc.splitTextToSize(direccion, 77)]) {
      doc.text(l, 157, yh, { align: 'center' });
      yh += 4.6;
    }
    doc.setFontSize(14).text(`COTIZACIÓN N°  ${q.numero}`, W / 2 + 4, Math.max(yh + 3, 38), { align: 'center' });

    const y0 = Math.max(yh + 3, 38) + 9;
    doc.setFontSize(8.8);
    const izq: [string, string][] = [
      ['Cliente', (d.cliente?.razonSocial ?? '').toUpperCase()],
      ['Atención', q.atencion],
      ['Celular', q.celular],
      ['Proyecto', proyecto],
      ['Ubicación', q.ubicacion],
    ];
    const der: [string, string][] = [
      ['Fecha', fechaPe(q.fecha)],
      ['Validez de oferta', `${q.validezDias} días`],
      ['Enviar orden a', d.datos.enviarOrdenA],
    ];
    // Columna derecha: etiqueta en 120 mm y valor desde 149 mm hasta el margen
    const xEtqDer = 120;
    const xValDer = 149;
    izq.forEach(([k, v], i) => {
      doc.setFont('helvetica', 'bold').setFontSize(8.8).text(k, M + 2, y0 + i * 4.6);
      textoQueEntre(`: ${v ?? ''}`, M + 26, y0 + i * 4.6, xEtqDer - 3 - (M + 26));
    });
    der.forEach(([k, v], i) => {
      doc.setFont('helvetica', 'bold').setFontSize(8.8).text(k, xEtqDer, y0 + i * 4.6);
      textoQueEntre(`: ${v ?? ''}`, xValDer, y0 + i * 4.6, W - M - 1 - xValDer);
    });
    doc.setFontSize(8.8);
    return y0 + izq.length * 4.6 + 2;
  };

  // ── Hoja 1: RESUMEN ────────────────────────────────────────────
  let y = cabecera(q.proyecto);

  // ── Tabla de ítems ─────────────────────────────────────────────
  const fino = 0.15;
  const grueso = 0.35;

  /** Fila de partida o de texto (negrita y sangría como en el Excel; sin precio = celdas vacías). */
  const filaLinea = (l: LineaCot, fmtCant: (n: number) => string): CellDef[] => {
    const estilo = { fontStyle: l.negrita ? ('bold' as const) : ('normal' as const) };
    const desc: CellDef = { content: l.descripcion, styles: { ...estilo, cellPadding: { top: 0.45, bottom: 0.45, left: 1.4 + (l.sangria ?? 0) * 3.5, right: 1.4 } } };
    if (l.tipo === 'texto') return [desc, ...[0, 1, 2, 3].map(() => ({ content: '' }))];
    const conPrecio = (l.precio || 0) > 0;
    return [
      desc,
      { content: l.unidad, styles: { ...estilo, halign: 'center' } },
      { content: l.cantidad ? fmtCant(l.cantidad) : '', styles: { ...estilo, halign: 'center' } },
      { content: conPrecio ? num(l.precio) : '', styles: { ...estilo, halign: 'right' } },
      { content: conPrecio ? num(totalLinea(l)) : '', styles: { ...estilo, halign: 'right' } },
    ];
  };
  /** Fila de título celeste de una sección, con su número (1.0, 2.0…) ocupando todas sus filas. */
  const filaTitulo = (n: number, titulo: string, filasSeccion: number): CellDef[] => [
    { content: `${n}.0`, rowSpan: filasSeccion, styles: { halign: 'center', valign: 'middle', fontStyle: 'bold', fontSize: 9.5 } },
    { content: titulo, styles: { fontStyle: 'bold', fillColor: CELESTE } },
    ...[0, 1, 2, 3].map(() => ({ content: '', styles: { fillColor: CELESTE } })),
  ];

  const filas: CellDef[][] = [];
  const tipos: TipoFila[] = [];
  q.secciones.forEach((s, i) => {
    const sub = subtotalSeccion(s);
    const lineas = lineasResumen(s);
    filas.push(filaTitulo(i + 1, s.titulo.toUpperCase(), lineas.length + 2));
    tipos.push('titulo');
    for (const l of lineas) {
      filas.push(filaLinea(l, cant));
      tipos.push('linea');
    }
    filas.push([
      { content: `SUB TOTAL ${mon}`, styles: { halign: 'right', fontStyle: 'bold' } },
      { content: 'UND.', styles: { halign: 'center', fontStyle: 'bold' } },
      { content: '1.0', styles: { halign: 'center', fontStyle: 'bold' } },
      { content: num(sub), styles: { halign: 'right', fontStyle: 'bold' } },
      { content: num(sub), styles: { halign: 'right', fontStyle: 'bold' } },
    ]);
    tipos.push('subtotal');
  });

  const encabezado = { fillColor: CELESTE, textColor: NEGRO, fontStyle: 'bold' as const, halign: 'center' as const, valign: 'middle' as const };
  const r1 = rejilla(doc);
  autoTable(doc, {
    didDrawCell: r1.didDrawCell,
    startY: y,
    margin: { left: M, right: M, top: 16, bottom: 16 },
    theme: 'plain',
    head: [
      [
        { content: 'Item', rowSpan: 2, styles: encabezado },
        { content: 'Descripción', rowSpan: 2, styles: encabezado },
        { content: 'Unidad', rowSpan: 2, styles: encabezado },
        { content: 'Cantidad', rowSpan: 2, styles: encabezado },
        { content: 'Precio', colSpan: 2, styles: encabezado },
      ],
      [
        { content: 'unitario', styles: encabezado },
        { content: 'Total', styles: encabezado },
      ],
    ],
    body: filas,
    styles: { font: 'helvetica', fontSize: 8.3, cellPadding: { top: 0.45, bottom: 0.45, left: 1.4, right: 1.4 }, textColor: NEGRO, lineColor: NEGRO, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 16 }, 2: { cellWidth: 20 }, 3: { cellWidth: 20 }, 4: { cellWidth: 25 }, 5: { cellWidth: 26 } },
  });
  r1.trazar(tipos);
  y = finTabla() + 5;

  // ── Inversión (pasa a otra hoja solo si no entra completa) ─────
  const notas = q.notas.split('\n').map((n) => n.trim()).filter(Boolean);
  const nCuentas = d.datos.cuentas.reduce((s, c) => s + (c.cci ? 2 : 1), 0) + (d.datos.cuentaDetraccion?.numero ? (d.datos.cuentaDetraccion.cci ? 2 : 1) : 0);
  const lineasIzq = (q.tiempoEntrega.trim() ? 1 : 0) + (q.hitos.length ? q.hitos.length + 1 : 0) + (notas.length ? notas.length + 1 : 0);
  const alto = Math.max(12 + lineasIzq * 4.4, 22.2 + (nCuentas ? 12.6 + nCuentas * 4.4 : 0));
  if (y + alto > H - 12) {
    doc.addPage();
    y = 18;
  }
  const xDer = 125; // columna de los montos (alineada con "unitario")
  const anchoEtq = W - M - xDer - 30;
  doc.setLineWidth(grueso).setDrawColor(...NEGRO);
  doc.rect(M, y, W - 2 * M, 6);
  doc.line(xDer - 18, y, xDer - 18, y + 6);
  doc.line(W - M - 30, y, W - M - 30, y + 6);
  doc.setFont('helvetica', 'bold').setFontSize(9);
  doc.text('INVERSIÓN', xDer - 20, y + 4.2, { align: 'right' });
  doc.text(`SUB TOTAL (${mon})`, xDer - 18 + (anchoEtq + 18) / 2, y + 4.2, { align: 'center' });
  doc.text(num(t.valorVenta), W - M - 1.5, y + 4.2, { align: 'right' });

  let yr = y + 6;
  doc.setLineWidth(fino);
  const filaMonto = (etq: string, valor: string, negrita = false, centrar = false) => {
    doc.setFont('helvetica', negrita ? 'bold' : 'normal').setFontSize(8.8);
    doc.rect(xDer - 18, yr, anchoEtq + 18, 5.4);
    doc.rect(W - M - 30, yr, 30, 5.4);
    doc.text(etq, centrar ? xDer - 18 + (anchoEtq + 18) / 2 : xDer - 16.5, yr + 3.9, { align: centrar ? 'center' : 'left' });
    doc.text(valor, W - M - 1.5, yr + 3.9, { align: 'right' });
    yr += 5.4;
  };
  filaMonto(`Valor de venta ${mon}`, num(t.valorVenta));
  filaMonto('I.G.V.        18%', num(t.igv));
  doc.setLineWidth(grueso);
  filaMonto(`TOTAL ${mon}`, num(t.total), true, true);

  // ── Condiciones y notas (izquierda) ────────────────────────────
  let yc = y + 12;
  const anchoIzq = xDer - 22 - M;
  const linea = (texto: string, opciones: { negrita?: boolean; rojo?: boolean } = {}) => {
    doc.setFont('helvetica', opciones.negrita ? 'bold' : 'normal').setFontSize(9).setTextColor(...(opciones.rojo ? ROJO : NEGRO));
    for (const p of doc.splitTextToSize(texto, anchoIzq)) {
      doc.text(p, M + 2, yc);
      yc += 4.4;
    }
    doc.setTextColor(...NEGRO);
  };
  if (q.tiempoEntrega.trim()) linea(`Tiempo de entrega: ${q.tiempoEntrega.trim()}`, { negrita: true });
  if (q.hitos.length) {
    linea('Forma de pago:', { negrita: true });
    for (const h of q.hitos) linea(`${h.descripcion} : ${h.porcentaje}%`);
  }
  if (notas.length) {
    linea('Notas :');
    for (const n of notas) linea(n, { rojo: true });
  }

  // ── Cuentas (derecha) ──────────────────────────────────────────
  let yb = yr + 8;
  const filasCuentas: [string, string, string][] = [];
  for (const c of d.datos.cuentas) {
    filasCuentas.push([c.banco.toUpperCase(), c.numero, c.moneda === 'USD' ? 'USD' : 'SOLES']);
    if (c.cci) filasCuentas.push(['CCI', c.cci, '']);
  }
  if (d.datos.cuentaDetraccion?.numero) {
    filasCuentas.push(['C. DETRACCIÓN', d.datos.cuentaDetraccion.numero, '']);
    if (d.datos.cuentaDetraccion.cci) filasCuentas.push(['CCI', d.datos.cuentaDetraccion.cci, '']);
  }
  if (filasCuentas.length) {
    if (yb + 6 + filasCuentas.length * 4.4 > H - 14) {
      doc.addPage();
      yb = 20;
    }
    doc.setFont('helvetica', 'bold').setFontSize(8.8);
    doc.text('Cuentas', xDer - 16.5, yb);
    doc.setLineWidth(0.2).line(xDer - 16.5, yb + 0.7, xDer - 16.5 + doc.getTextWidth('Cuentas'), yb + 0.7);
    doc.text('N°', xDer + 12, yb);
    yb += 4.6;
    doc.setFont('helvetica', 'normal');
    for (const [a, b, c] of filasCuentas) {
      doc.text(a, xDer - 16.5, yb);
      doc.text(b, xDer + 12, yb);
      if (c) doc.text(c, W - M - 4, yb, { align: 'right' });
      yb += 4.4;
    }
  }

  // ── Hojas de DETALLE: una por cada área con grupos ─────────────
  const cantDetalle = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-US') : num(n));
  for (const s of q.secciones.filter(conDetalle)) {
    doc.addPage();
    const yd = cabecera(s.detalle?.trim() || s.titulo);
    const filasDet: CellDef[][] = [];
    const tiposDet: TipoFila[] = [];
    s.grupos!.forEach((g, gi) => {
      filasDet.push(filaTitulo(gi + 1, g.titulo, g.lineas.length + 2));
      tiposDet.push('titulo');
      for (const l of g.lineas) {
        filasDet.push(filaLinea(l, cantDetalle));
        tiposDet.push('linea');
      }
      filasDet.push([
        { content: `Sub Total (${mon})`, styles: { halign: 'right', fontStyle: 'bold' } },
        ...[0, 1, 2].map(() => ({ content: '' })),
        { content: num(subtotalGrupo(g)), styles: { halign: 'right', fontStyle: 'bold' } },
      ]);
      tiposDet.push('subtotal');
    });
    const r2 = rejilla(doc);
    autoTable(doc, {
      didDrawCell: r2.didDrawCell,
      startY: yd,
      margin: { left: M, right: M, top: 16, bottom: 16 },
      theme: 'plain',
      head: [
        [
          { content: 'Item', rowSpan: 2, styles: encabezado },
          { content: 'Descripción', rowSpan: 2, styles: encabezado },
          { content: 'Unidad', rowSpan: 2, styles: encabezado },
          { content: 'Cant.', rowSpan: 2, styles: encabezado },
          { content: 'Precio Venta', colSpan: 2, styles: encabezado },
        ],
        [
          { content: 'Unitario', styles: encabezado },
          { content: 'Total', styles: encabezado },
        ],
      ],
      body: filasDet,
      styles: { font: 'helvetica', fontSize: 8.3, cellPadding: { top: 0.45, bottom: 0.45, left: 1.4, right: 1.4 }, textColor: NEGRO, lineColor: NEGRO, overflow: 'linebreak' },
      columnStyles: { 0: { cellWidth: 16 }, 2: { cellWidth: 18 }, 3: { cellWidth: 16 }, 4: { cellWidth: 25 }, 5: { cellWidth: 28 } },
    });
    r2.trazar(tiposDet);
    let yi = finTabla();
    if (yi + 22 > H - 12) {
      doc.addPage();
      yi = 18;
    }
    // "Inversión Total, en US$" alineada con la columna Total
    doc.setDrawColor(...NEGRO).setLineWidth(grueso).rect(M, yi, W - 2 * M, 6);
    doc.line(W - M - 28, yi, W - M - 28, yi + 6);
    doc.setFont('helvetica', 'bold').setFontSize(9);
    doc.text(`Inversión Total, en ${mon}`, W - M - 30, yi + 4.2, { align: 'right' });
    doc.text(num(subtotalSeccion(s)), W - M - 1.5, yi + 4.2, { align: 'right' });
    doc.setTextColor(...ROJO).text('Notas : Los precios no incluyen el IGV', M + 2, yi + 16);
    doc.setTextColor(...NEGRO);
  }

  // ── Marco negro y numeración de páginas ────────────────────────
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setDrawColor(...NEGRO).setLineWidth(0.5).rect(8, 8, W - 16, H - 16);
    if (paginas > 1) {
      doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(90, 90, 90);
      doc.text(`${q.numero} · Página ${p} de ${paginas}`, W - 10, H - 4, { align: 'right' });
      doc.setTextColor(...NEGRO);
    }
  }

  doc.save(`${q.numero} - ${q.proyecto || 'cotizacion'}.pdf`.replace(/[\\/:*?"<>|]/g, '-'));
}
