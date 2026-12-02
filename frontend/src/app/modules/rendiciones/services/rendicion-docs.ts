import type { CellInput } from 'jspdf-autotable';
import { encajar, logoParaPdf } from '../../../shared/utils/logo-empresa';
import type { Entrega, Gasto } from './rendiciones-api.service';

/**
 * Formatos de COLDWORK para la rendición de cuentas (PDF y Excel), iguales a sus hojas:
 *  · RENDICIÓN: nombre, fecha de depósito, motivo y tabla Fecha · Descripción · Tipo · Número ·
 *    RUC · Razón social · Base imponible · IGV · Total, con TOTAL al pie.
 *  · PLANILLA POR GASTO DE MOVILIDAD - POR TRABAJADOR (inciso a1 del art. 37 de la LIR e inciso v
 *    del art. 21 de su Reglamento): datos de la empresa y del trabajador, desplazamientos con
 *    motivo, destino, dpto./código y proyecto, monto por viaje y por día, firmas y base legal.
 */

const CELESTE: [number, number, number] = [0, 176, 240];
const NEGRO: [number, number, number] = [0, 0, 0];
const BLANCO: [number, number, number] = [255, 255, 255];
const ARGB_CELESTE = 'FF00B0F0';

export interface DatosDocRendicion {
  empresa: { razonSocial: string; ruc: string };
  representante: { nombre: string; dni: string };
  trabajador: { nombre: string; dni: string };
  entrega: Entrega;
  gastos: Gasto[];
}

const TIPO: Record<string, string> = { '01': 'Factura', '03': 'Boleta', '12': 'Ticket', DJ: 'Decl. jurada' };
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];

const fechaPe = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '');
const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (n: number) => Math.round(n * 100) / 100;
const simbolo = (d: DatosDocRendicion) => (d.entrega.moneda === 'USD' ? 'US$' : 'S/');
const hoyIso = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
const nombreArchivo = (s: string) => s.replace(/[\\/:*?"<>|]/g, '-');

/** "Noviembre 2026" o "Noviembre – Diciembre 2026" si el viaje cruza meses. */
export function periodo(desde: string, hasta: string): string {
  const [a1, m1] = desde.split('-').map(Number);
  const [a2, m2] = hasta.split('-').map(Number);
  if (a1 === a2 && m1 === m2) return `${MESES[m1 - 1]} ${a1}`;
  return a1 === a2 ? `${MESES[m1 - 1]} – ${MESES[m2 - 1]} ${a2}` : `${MESES[m1 - 1]} ${a1} – ${MESES[m2 - 1]} ${a2}`;
}

/** Movilidades ordenadas por fecha, con el total del día en la última fila de cada fecha. */
export function filasMovilidad(gastos: Gasto[]) {
  const mov = gastos.filter((g) => g.categoria === 'movilidad').sort((a, b) => a.fecha.localeCompare(b.fecha));
  const porDia = new Map<string, number>();
  for (const g of mov) porDia.set(g.fecha, r2((porDia.get(g.fecha) ?? 0) + g.total));
  return mov.map((g, i) => ({ g, dia: mov[i + 1]?.fecha === g.fecha ? null : (porDia.get(g.fecha) ?? 0) }));
}

async function base() {
  const [{ jsPDF }, { autoTable }, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), logoParaPdf()]);
  return { doc: new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' }), autoTable, logo };
}

// =====================================================================
// RENDICIÓN DE GASTOS
// =====================================================================
export async function pdfRendicion(d: DatosDocRendicion) {
  const { doc, autoTable, logo } = await base();
  const M = 12;
  if (logo) {
    const t = encajar(logo, 62, 18);
    doc.addImage(logo.data, 'PNG', M, 9, t.ancho, t.alto, undefined, 'FAST');
  }
  let y = 34;
  doc.setTextColor(...NEGRO).setFontSize(10);
  for (const [k, v] of [
    ['Nombre y Apellido:', d.trabajador.nombre],
    ['Fecha Depósito:', fechaPe(d.entrega.desde)],
    ['Motivo:', `${d.entrega.motivo}${d.entrega.destino ? ' · ' + d.entrega.destino : ''}  (${d.entrega.numero})`],
  ]) {
    doc.setFont('helvetica', 'bold').text(k, M, y);
    doc.setFont('helvetica', 'normal').text(v, M + 38, y);
    y += 5.5;
  }
  const total = r2(d.gastos.reduce((s, g) => s + g.total, 0));
  const filas: CellInput[][] = d.gastos
    .slice()
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((g) => [fechaPe(g.fecha), g.descripcion, TIPO[g.tipoDoc] ?? g.tipoDoc, g.serieNumero, g.ruc, g.proveedor, num(r2(g.total - g.igv)), num(g.igv), num(g.total)]);
  filas.push([
    { content: 'TOTAL', colSpan: 8, styles: { halign: 'center', fillColor: CELESTE, textColor: BLANCO } },
    { content: `${simbolo(d)} ${num(total)}`, styles: { halign: 'right', fontStyle: 'bold' } },
  ]);
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    theme: 'grid',
    head: [['Fecha', 'Descripción', 'Tipo', 'Número Fact', 'RUC', 'Razón social', 'Base imponible', 'IGV', 'Total']],
    body: filas,
    styles: { fontSize: 8.5, cellPadding: 1.4, lineColor: NEGRO, lineWidth: 0.15, textColor: NEGRO },
    headStyles: { fillColor: CELESTE, textColor: BLANCO, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { cellWidth: 20 }, 2: { cellWidth: 24 }, 3: { cellWidth: 26 }, 4: { cellWidth: 24 }, 6: { halign: 'right', cellWidth: 26 }, 7: { halign: 'right', cellWidth: 20 }, 8: { halign: 'right', cellWidth: 24 } },
  });
  doc.save(nombreArchivo(`Rendición ${d.entrega.numero} - ${d.trabajador.nombre}.pdf`));
}

// =====================================================================
// PLANILLA POR GASTO DE MOVILIDAD - POR TRABAJADOR
// =====================================================================
export const BASE_LEGAL =
  'Base Legal: Inciso a1) del artículo 37º del TUO de la Ley del Impuesto a la Renta e inciso v) del artículo 21º del Reglamento de la Ley del Impuesto a la Renta.';
export const NOTAS_PLANILLA = ['(*) Numeración de la planilla', '(**) La falta de alguno de estos datos inhabilita la planilla para la sustentación del gasto que corresponda a tal desplazamiento.'];

export async function pdfMovilidad(d: DatosDocRendicion) {
  const { doc, autoTable, logo } = await base();
  const W = 297;
  const M = 12;
  const ancho = W - 2 * M;
  if (logo) {
    const t = encajar(logo, 62, 18);
    doc.addImage(logo.data, 'PNG', M, 8, t.ancho, t.alto, undefined, 'FAST');
  }
  // Título
  doc.setFillColor(...CELESTE).rect(M, 30, ancho, 6, 'F');
  doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...BLANCO).text('PLANILLA POR GASTO DE MOVILIDAD - POR TRABAJADOR', W / 2, 34.2, { align: 'center' });
  doc.setTextColor(...NEGRO).setDrawColor(...NEGRO).setLineWidth(0.2);

  const caja = (x: number, yy: number, w: number, texto: string, negrita = true) => {
    doc.rect(x, yy - 4, w, 5.5);
    doc.setFont('helvetica', negrita ? 'bold' : 'normal').text(texto, x + 1.5, yy);
  };
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold').text('Razón Social', M, 43);
  caja(M + 28, 43, 150, d.empresa.razonSocial.toUpperCase());
  doc.setFont('helvetica', 'bold').text('RUC', M, 48.5);
  caja(M + 28, 48.5, 150, d.empresa.ruc);
  doc.setFont('helvetica', 'bold').text('Número de Planilla (*):', W - M - 32, 43, { align: 'right' });
  caja(W - M - 30, 43, 30, d.entrega.numero.replace('REN', 'PM'));
  doc.setFont('helvetica', 'bold').text('Periodo', M, 57);
  caja(M + 28, 57, 150, periodo(d.entrega.desde, d.entrega.hasta), false);
  doc.setFont('helvetica', 'bold').text('Fecha de Emisión:', W - M - 32, 57, { align: 'right' });
  caja(W - M - 30, 57, 30, fechaPe(hoyIso()), false);

  doc.setFont('helvetica', 'bold').text('Datos del Trabajador (**)', M, 64);
  autoTable(doc, {
    startY: 65.5,
    margin: { left: M, right: M + 22 },
    theme: 'grid',
    body: [
      ['Nombres y Apellidos', d.trabajador.nombre.toUpperCase()],
      ['D.N.I.', d.trabajador.dni],
    ],
    styles: { fontSize: 9, cellPadding: 1.2, lineColor: NEGRO, lineWidth: 0.15, textColor: NEGRO },
    columnStyles: { 0: { cellWidth: 120 } },
  });

  const filas = filasMovilidad(d.gastos);
  const total = r2(filas.reduce((s, f) => s + f.g.total, 0));
  const cuerpo: CellInput[][] = filas.map(({ g, dia }) => [
    fechaPe(g.fecha),
    g.descripcion,
    g.destino,
    g.dpto,
    g.proyecto,
    { content: num(g.total), styles: { halign: 'right' } },
    { content: dia === null ? '' : num(dia), styles: { halign: 'right' } },
  ]);
  cuerpo.push([
    { content: '', colSpan: 5, styles: { lineWidth: 0 } },
    { content: 'TOTAL', styles: { halign: 'center', fontStyle: 'bold', fillColor: CELESTE, textColor: BLANCO } },
    { content: `${simbolo(d)} ${num(total)}`, styles: { halign: 'right', fontStyle: 'bold', fillColor: CELESTE, textColor: BLANCO } },
  ]);
  const cab = { fillColor: CELESTE, textColor: BLANCO, fontStyle: 'bold' as const, halign: 'center' as const, valign: 'middle' as const };
  autoTable(doc, {
    startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6,
    margin: { left: M, right: M, bottom: 48 },
    theme: 'grid',
    head: [
      [
        { content: 'Fecha del Gasto (**)', rowSpan: 2, styles: cab },
        { content: 'Desplazamiento (**)', colSpan: 4, styles: cab },
        { content: 'Monto gastado por', colSpan: 2, styles: cab },
      ],
      [
        { content: 'Motivo', styles: cab },
        { content: 'Destino', styles: cab },
        { content: 'Dpto Código', styles: cab },
        { content: 'N° Proyecto', styles: cab },
        { content: 'Viaje', styles: cab },
        { content: 'Día', styles: cab },
      ],
    ],
    body: cuerpo,
    styles: { fontSize: 8.5, cellPadding: 1.3, lineColor: NEGRO, lineWidth: 0.15, textColor: NEGRO },
    columnStyles: { 0: { cellWidth: 24, halign: 'center' }, 3: { cellWidth: 24 }, 4: { cellWidth: 34 }, 5: { cellWidth: 22 }, 6: { cellWidth: 22 } },
  });

  // Firmas
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24;
  if (y > 175) {
    doc.addPage();
    y = 40;
  }
  doc.setLineWidth(0.4);
  doc.line(M + 25, y, M + 100, y);
  doc.line(W - M - 110, y, W - M - 35, y);
  doc.setFont('helvetica', 'bold').setFontSize(9);
  doc.text(d.trabajador.nombre.toUpperCase(), M + 62.5, y + 4.5, { align: 'center' });
  doc.text(`DNI: ${d.trabajador.dni}`, M + 62.5, y + 9, { align: 'center' });
  doc.text(d.representante.nombre.toUpperCase(), W - M - 72.5, y + 4.5, { align: 'center' });
  doc.text(`DNI: ${d.representante.dni}`, W - M - 72.5, y + 9, { align: 'center' });

  // Base legal y notas
  doc.setFont('helvetica', 'normal').setFontSize(8.5);
  let yn = y + 17;
  for (const l of [BASE_LEGAL, 'Nota:', ...NOTAS_PLANILLA]) {
    for (const p of doc.splitTextToSize(l, W - 2 * M - 20)) {
      doc.text(p, M + 10, yn);
      yn += 4;
    }
  }
  doc.save(nombreArchivo(`Planilla de movilidad ${d.entrega.numero.replace('REN', 'PM')} - ${d.trabajador.nombre}.pdf`));
}

// =====================================================================
// Excel (mismos formatos, para quien trabaja en hoja de cálculo)
// =====================================================================
type Hoja = import('exceljs').Worksheet;

async function libroConLogo(nombreHoja: string) {
  const [{ Workbook }, logo] = await Promise.all([import('exceljs'), logoParaPdf()]);
  const libro = new Workbook();
  const hoja = libro.addWorksheet(nombreHoja, { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  if (logo) {
    const t = encajar(logo, 260, 70); // píxeles
    const img = libro.addImage({ base64: logo.data, extension: 'png' });
    hoja.addImage(img, { tl: { col: 0, row: 0 }, ext: { width: t.ancho, height: t.alto } });
  }
  return { libro, hoja };
}

const borde = { top: { style: 'thin' as const }, left: { style: 'thin' as const }, bottom: { style: 'thin' as const }, right: { style: 'thin' as const } };

function celdaCabecera(hoja: Hoja, ref: string, texto: string) {
  const c = hoja.getCell(ref);
  c.value = texto;
  c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB_CELESTE } };
  c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  c.border = borde;
}

async function descargar(libro: import('exceljs').Workbook, nombre: string) {
  const buf = await libro.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo(nombre);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function excelRendicion(d: DatosDocRendicion) {
  const { libro, hoja } = await libroConLogo('Rendición');
  hoja.columns = [12, 34, 14, 16, 14, 30, 16, 12, 14].map((width) => ({ width }));
  const etiquetas: [string, string][] = [
    ['Nombre y Apellido:', d.trabajador.nombre],
    ['Fecha Depósito:', fechaPe(d.entrega.desde)],
    ['Motivo:', `${d.entrega.motivo}${d.entrega.destino ? ' · ' + d.entrega.destino : ''} (${d.entrega.numero})`],
  ];
  etiquetas.forEach(([k, v], i) => {
    hoja.getCell(`A${6 + i}`).value = k;
    hoja.getCell(`A${6 + i}`).font = { bold: true };
    hoja.getCell(`C${6 + i}`).value = v;
  });
  const enc = ['Fecha', 'Descripción', 'Tipo', 'Número Fact', 'RUC', 'Razón social', 'Base imponible', 'IGV', 'Total'];
  enc.forEach((t, i) => celdaCabecera(hoja, `${String.fromCharCode(65 + i)}10`, t));
  let fila = 11;
  for (const g of d.gastos.slice().sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const valores = [fechaPe(g.fecha), g.descripcion, TIPO[g.tipoDoc] ?? g.tipoDoc, g.serieNumero, g.ruc, g.proveedor, r2(g.total - g.igv), g.igv, g.total];
    valores.forEach((v, i) => {
      const c = hoja.getCell(fila, i + 1);
      c.value = v;
      c.border = borde;
      if (i >= 6) c.numFmt = '#,##0.00';
    });
    fila++;
  }
  hoja.mergeCells(`A${fila}:H${fila}`);
  celdaCabecera(hoja, `A${fila}`, 'TOTAL');
  const t = hoja.getCell(`I${fila}`);
  t.value = { formula: `SUM(I11:I${fila - 1})`, result: r2(d.gastos.reduce((s, g) => s + g.total, 0)) };
  t.numFmt = `"${simbolo(d)} "#,##0.00`;
  t.font = { bold: true };
  t.border = borde;
  await descargar(libro, `Rendición ${d.entrega.numero} - ${d.trabajador.nombre}.xlsx`);
}

export async function excelMovilidad(d: DatosDocRendicion) {
  const { libro, hoja } = await libroConLogo('Planilla de movilidad');
  hoja.columns = [14, 40, 30, 14, 14, 12, 12].map((width) => ({ width }));
  hoja.mergeCells('A6:G6');
  celdaCabecera(hoja, 'A6', 'PLANILLA POR GASTO DE MOVILIDAD - POR TRABAJADOR');
  const dato = (fila: number, etq: string, valor: string) => {
    hoja.getCell(`A${fila}`).value = etq;
    hoja.getCell(`A${fila}`).font = { bold: true };
    hoja.getCell(`B${fila}`).value = valor;
    hoja.getCell(`B${fila}`).border = borde;
  };
  dato(8, 'Razón Social', d.empresa.razonSocial.toUpperCase());
  dato(9, 'RUC', d.empresa.ruc);
  dato(11, 'Periodo', periodo(d.entrega.desde, d.entrega.hasta));
  hoja.getCell('E8').value = 'Número de Planilla (*):';
  hoja.getCell('E8').font = { bold: true };
  hoja.getCell('G8').value = d.entrega.numero.replace('REN', 'PM');
  hoja.getCell('G8').border = borde;
  hoja.getCell('E11').value = 'Fecha de Emisión:';
  hoja.getCell('E11').font = { bold: true };
  hoja.getCell('G11').value = fechaPe(hoyIso());
  hoja.getCell('G11').border = borde;
  hoja.getCell('A13').value = 'Datos del Trabajador (**)';
  hoja.getCell('A13').font = { bold: true };
  dato(14, 'Nombres y Apellidos', d.trabajador.nombre.toUpperCase());
  dato(15, 'D.N.I.', d.trabajador.dni);

  hoja.mergeCells('A17:A18');
  celdaCabecera(hoja, 'A17', 'Fecha del Gasto (**)');
  hoja.mergeCells('B17:E17');
  celdaCabecera(hoja, 'B17', 'Desplazamiento (**)');
  hoja.mergeCells('F17:G17');
  celdaCabecera(hoja, 'F17', 'Monto gastado por');
  ['Motivo', 'Destino', 'Dpto Código', 'N° Proyecto', 'Viaje', 'Día'].forEach((t, i) => celdaCabecera(hoja, `${String.fromCharCode(66 + i)}18`, t));
  let fila = 19;
  const filas = filasMovilidad(d.gastos);
  for (const { g, dia } of filas) {
    [fechaPe(g.fecha), g.descripcion, g.destino, g.dpto, g.proyecto, g.total, dia ?? ''].forEach((v, i) => {
      const c = hoja.getCell(fila, i + 1);
      c.value = v;
      c.border = borde;
      if (i >= 5) c.numFmt = '#,##0.00';
    });
    fila++;
  }
  celdaCabecera(hoja, `F${fila}`, 'TOTAL');
  const t = hoja.getCell(`G${fila}`);
  t.value = { formula: `SUM(F19:F${fila - 1})`, result: r2(filas.reduce((s, f) => s + f.g.total, 0)) };
  t.numFmt = `"${simbolo(d)} "#,##0.00`;
  t.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ARGB_CELESTE } };
  t.border = borde;

  const firmas = fila + 4;
  hoja.getCell(`B${firmas}`).value = d.trabajador.nombre.toUpperCase();
  hoja.getCell(`B${firmas + 1}`).value = `DNI: ${d.trabajador.dni}`;
  hoja.getCell(`E${firmas}`).value = d.representante.nombre.toUpperCase();
  hoja.getCell(`E${firmas + 1}`).value = `DNI: ${d.representante.dni}`;
  for (const ref of [`B${firmas}`, `B${firmas + 1}`, `E${firmas}`, `E${firmas + 1}`]) hoja.getCell(ref).font = { bold: true };
  hoja.getCell(`B${firmas}`).border = { top: { style: 'medium' } };
  hoja.getCell(`E${firmas}`).border = { top: { style: 'medium' } };
  [BASE_LEGAL, 'Nota:', ...NOTAS_PLANILLA].forEach((l, i) => (hoja.getCell(`B${firmas + 3 + i}`).value = l));
  await descargar(libro, `Planilla de movilidad ${d.entrega.numero.replace('REN', 'PM')} - ${d.trabajador.nombre}.xlsx`);
}
