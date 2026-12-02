import { encajar, logoParaPdf } from '../../../shared/utils/logo-empresa';
import type { CuentaFinanciera } from '../models/finanzas.model';
import { ESTADOS_TRF, TIPOS, type Transferencia } from './transferencias-api.service';

/** Constancia de una transferencia (PDF) y relación de transferencias (Excel). */
export interface DatosDocTransferencia {
  t: Transferencia;
  empresa: string;
  origen?: CuentaFinanciera;
  destinoPropio?: CuentaFinanciera;
  factura: string;
}

const AZUL: [number, number, number] = [3, 105, 161];
const GRIS: [number, number, number] = [100, 116, 139];
const NEGRO: [number, number, number] = [15, 23, 42];

const num = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sim = (m: string) => (m === 'USD' ? 'US$' : 'S/');
const fechaPe = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const fechaHora = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
};
const nombreArchivo = (s: string) => s.replace(/[\\/:*?"<>|]/g, '-');

function abono(d: DatosDocTransferencia) {
  const t = d.t;
  if (t.tipo === 'propia') return { cuenta: d.destinoPropio?.numero || d.destinoPropio?.nombre || '', titular: d.empresa, banco: d.destinoPropio?.banco ?? '', doc: '' };
  return { cuenta: t.destinatario.cci || t.destinatario.numero || '', titular: t.destinatario.nombre ?? '', banco: t.destinatario.banco ?? '', doc: t.destinatario.documento ?? '' };
}

export async function pdfTransferencia(d: DatosDocTransferencia) {
  const [{ jsPDF }, logo] = await Promise.all([import('jspdf'), logoParaPdf()]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const t = d.t;
  const M = 18;
  const W = 210;
  if (logo) {
    const e = encajar(logo, 55, 16);
    doc.addImage(logo.data, 'PNG', M, 12, e.ancho, e.alto, undefined, 'FAST');
  }
  doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...NEGRO);
  doc.text(t.estado === 'ejecutada' ? 'Constancia de transferencia' : 'Solicitud de transferencia', W - M, 18, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS);
  doc.text(`${t.numero} · ${ESTADOS_TRF[t.estado].nombre}`, W - M, 23.5, { align: 'right' });

  let y = 38;
  doc.setDrawColor(147, 197, 253).setLineWidth(0.3).roundedRect(M, y, W - 2 * M, 22, 2, 2);
  doc.setFontSize(11).setTextColor(...AZUL).setFont('helvetica', 'bold').text('Importe', M + 5, y + 13);
  doc.setFontSize(16).setTextColor(...NEGRO).text(`${sim(t.moneda)} ${num(t.monto)}`, W - M - 5, y + 13.5, { align: 'right' });
  y += 30;

  const a = abono(d);
  const col = (x: number, titulo: string, cuenta: string, l1: string, l2: string) => {
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...GRIS).text(titulo, x, y);
    doc.setFont('courier', 'bold').setFontSize(11).setTextColor(...AZUL).text(cuenta || '—', x, y + 6);
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...NEGRO);
    doc.text(doc.splitTextToSize(l1, 78) as string[], x, y + 12);
    doc.text(l2, x, y + 21);
  };
  col(M, 'Cuenta de cargo', d.origen?.numero || d.origen?.nombre || '', d.empresa, d.origen?.banco ?? '');
  col(W / 2 + 2, 'Cuenta de abono', a.cuenta, a.titular + (a.doc ? ` · ${a.doc}` : ''), a.banco + (t.destinatario.swift ? ` · SWIFT ${t.destinatario.swift}` : ''));
  y += 30;
  doc.setDrawColor(226, 232, 240).line(M, y, W - M, y);
  y += 8;

  const filas: [string, string][] = [
    ['Operación', TIPOS[t.tipo]],
    ['Concepto', t.concepto],
    ...(d.factura ? ([['Factura que paga', d.factura]] as [string, string][]) : []),
    ...(t.contrapartida ? ([['Cuenta contable', t.contrapartida]] as [string, string][]) : []),
    ['Comisión del banco', `${sim(t.moneda)} ${num(t.comision)}`],
    ['Total a cargar', `${sim(t.moneda)} ${num(t.monto + t.comision)}`],
    ['Solicitado por', `${t.solicitadoNombre} · ${fechaHora(t.creadoEn)}`],
    ...t.firmas.map((f, i) => [`${i + 1}.ª firma`, `${f.nombre} · ${fechaHora(f.fecha)}`] as [string, string]),
    ...(t.estado === 'ejecutada' ? ([['N.° de operación', `${t.referenciaBanco} · ${fechaPe(t.fechaEjecucion)}`]] as [string, string][]) : []),
    ...(t.estado === 'rechazada' ? ([['Motivo del rechazo', t.motivoRechazo]] as [string, string][]) : []),
  ];
  for (const [k, v] of filas) {
    const lineas = doc.splitTextToSize(v || '—', W - 2 * M - 50) as string[];
    doc.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(...GRIS).text(k, M, y);
    doc.setTextColor(...NEGRO).text(lineas, M + 50, y);
    y += 6.5 * lineas.length;
  }
  if (t.estado === 'pendiente') {
    y += 4;
    doc.setFontSize(9).setTextColor(...GRIS).text(`Pendiente: ${t.firmasRequeridas - t.firmas.length} firma(s) por completar.`, M, y);
  }
  doc.setFontSize(7.5).setTextColor(...GRIS).text(`Generado el ${fechaHora(new Date().toISOString())}`, M, 285);
  doc.save(nombreArchivo(`${t.numero}.pdf`));
}

export async function excelTransferencias(lista: DatosDocTransferencia[], nombre: string) {
  const { Workbook } = await import('exceljs');
  const libro = new Workbook();
  const hoja = libro.addWorksheet('Transferencias', { pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  hoja.columns = [
    { header: 'N.°', width: 11 },
    { header: 'Fecha solicitud', width: 14 },
    { header: 'Tipo', width: 14 },
    { header: 'Cuenta de cargo', width: 26 },
    { header: 'Beneficiario', width: 30 },
    { header: 'RUC / DNI', width: 13 },
    { header: 'Banco', width: 16 },
    { header: 'Cuenta / CCI', width: 24 },
    { header: 'Concepto', width: 36 },
    { header: 'Moneda', width: 8 },
    { header: 'Importe', width: 14 },
    { header: 'Comisión', width: 11 },
    { header: 'Firmas', width: 26 },
    { header: 'Estado', width: 13 },
    { header: 'N.° operación', width: 16 },
    { header: 'Fecha ejecución', width: 14 },
  ];
  for (const d of lista) {
    const t = d.t;
    const a = abono(d);
    hoja.addRow([
      t.numero,
      fechaPe(t.creadoEn),
      TIPOS[t.tipo],
      [d.origen?.nombre, d.origen?.numero].filter(Boolean).join(' · '),
      a.titular,
      a.doc,
      a.banco,
      a.cuenta,
      t.concepto,
      t.moneda,
      t.monto,
      t.comision,
      t.firmas.map((f) => f.nombre).join(', '),
      ESTADOS_TRF[t.estado].nombre,
      t.referenciaBanco,
      fechaPe(t.fechaEjecucion),
    ]);
  }
  const cab = hoja.getRow(1);
  cab.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0369A1' } };
  hoja.getColumn(11).numFmt = '#,##0.00';
  hoja.getColumn(12).numFmt = '#,##0.00';
  hoja.views = [{ state: 'frozen', ySplit: 1 }];
  hoja.autoFilter = { from: 'A1', to: 'P1' };

  const buf = await libro.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombreArchivo(nombre);
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
