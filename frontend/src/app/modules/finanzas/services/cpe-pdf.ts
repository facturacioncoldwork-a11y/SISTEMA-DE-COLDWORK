import type { CellInput } from 'jspdf-autotable';
import { encajar, logoParaPdf } from '../../../shared/utils/logo-empresa';
import { montoEnLetras } from '../utils/cpe';
import { DETRACCIONES_CPE, DOC_CLIENTE, MOTIVOS_NC, MOTIVOS_ND, numeroCpe, TIPOS_CPE, UNIDADES_CPE, type Cpe } from './cpe-api.service';

/** Representación impresa del comprobante de pago electrónico (A4). */
export interface DatosPdfCpe {
  cpe: Cpe;
  referencia?: Pick<Cpe, 'tipo' | 'serie' | 'numero' | 'fechaEmision'> | null;
  empresa: { razonSocial: string; ruc: string; direccion: string };
}

const NEGRO: [number, number, number] = [15, 23, 42];
const GRIS: [number, number, number] = [100, 116, 139];
const LINEA: [number, number, number] = [203, 213, 225];
const fechaPe = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const dinero = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cant = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 4 });

export async function pdfCpe({ cpe: c, referencia, empresa }: DatosPdfCpe) {
  const [{ jsPDF }, { autoTable }, QR, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('qrcode'), logoParaPdf()]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 12;
  const id = numeroCpe(c);
  const simbolo = c.moneda === 'USD' ? 'US$' : 'S/';

  // Cabecera: emisor | recuadro con RUC, tipo y número
  if (logo) {
    const t = encajar(logo, 50, 18);
    doc.addImage(logo.data, 'PNG', M, 10, t.ancho, t.alto, undefined, 'FAST');
  }
  doc.setTextColor(...NEGRO).setFont('helvetica', 'bold').setFontSize(10).text(empresa.razonSocial, M, 34);
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS);
  doc.text(doc.splitTextToSize(empresa.direccion || '', 110) as string[], M, 38.5);

  const bx = 135;
  const cx = (bx + W - M) / 2;
  doc.setDrawColor(...NEGRO).setLineWidth(0.4).rect(bx, 10, W - M - bx, 28);
  doc.setTextColor(...NEGRO).setFont('helvetica', 'bold').setFontSize(10.5).text(`R.U.C. ${empresa.ruc}`, cx, 17, { align: 'center' });
  doc.setFontSize(9).text(doc.splitTextToSize(TIPOS_CPE[c.tipo].nombre.toUpperCase(), W - M - bx - 6) as string[], cx, 23, { align: 'center' });
  doc.setFontSize(11).text(id, cx, 34, { align: 'center' });

  // Datos del comprobante y del cliente
  let y = 50;
  const par = (k: string, v: string, x: number, ancho: number) => {
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS).text(k, x, y);
    const lineas = doc.splitTextToSize(v || '—', ancho - 3) as string[];
    doc.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor(...NEGRO).text(lineas, x, y + 4);
    return lineas.length;
  };
  const ancho = (W - 2 * M) / 4;
  par('Fecha de emisión', `${fechaPe(c.fechaEmision)} ${c.horaEmision ?? ''}`.trim(), M, ancho);
  par('Moneda', c.moneda === 'USD' ? 'Dólares americanos' : 'Soles', M + ancho, ancho);
  par('Forma de pago', c.formaPago === 'credito' ? 'Crédito' : 'Contado', M + 2 * ancho, ancho);
  par(c.fechaVencimiento ? 'Vencimiento' : 'Tipo de cambio', c.fechaVencimiento ? fechaPe(c.fechaVencimiento) : c.tipoCambio ? String(c.tipoCambio) : '—', M + 3 * ancho, ancho);
  y += 12;
  const l1 = par('Cliente', c.cliente.nombre, M, ancho * 2.6);
  par(DOC_CLIENTE[c.cliente.tipoDoc] ?? 'Documento', c.cliente.numero || '—', M + ancho * 2.6, ancho * 1.4);
  y += 5 + 4 * l1;
  if (c.cliente.direccion) {
    const l2 = par('Dirección', c.cliente.direccion, M, W - 2 * M);
    y += 5 + 4 * l2;
  }

  // Notas: documento que modifican y motivo
  if ((c.tipo === '07' || c.tipo === '08') && referencia) {
    const motivo = (c.tipo === '07' ? MOTIVOS_NC : MOTIVOS_ND)[c.motivoCodigo] ?? c.motivoCodigo;
    doc.setFillColor(241, 245, 249).rect(M, y, W - 2 * M, 11, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...NEGRO);
    doc.text(`Documento que modifica: ${TIPOS_CPE[referencia.tipo].corto} ${numeroCpe(referencia)} del ${fechaPe(referencia.fechaEmision)}`, M + 2, y + 4);
    doc.setFont('helvetica', 'normal').text(doc.splitTextToSize(`Motivo: ${motivo} — ${c.motivoTexto}`, W - 2 * M - 4) as string[], M + 2, y + 8.5);
    y += 14;
  }

  // Detalle
  const filas: CellInput[][] = c.items.map((it, i) => [
    String(i + 1),
    cant(Number(it.cantidad)),
    UNIDADES_CPE[it.unidad] ?? it.unidad,
    it.descripcion + (it.afectacion === '20' ? ' (exonerado)' : it.afectacion === '30' ? ' (inafecto)' : ''),
    dinero(Number(it.valorUnitario)),
    dinero(Number(it.precioUnitario)),
    dinero(Number(it.valorVenta)),
  ]);
  autoTable(doc, {
    startY: y + 2,
    margin: { left: M, right: M },
    theme: 'grid',
    head: [['N.°', 'Cant.', 'Unidad', 'Descripción', 'V. unit.', 'P. unit.', 'Valor venta']],
    body: filas,
    styles: { fontSize: 8, cellPadding: 1.4, lineColor: LINEA, lineWidth: 0.15, textColor: NEGRO },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 15, halign: 'right' },
      2: { cellWidth: 20 },
      4: { cellWidth: 21, halign: 'right' },
      5: { cellWidth: 21, halign: 'right' },
      6: { cellWidth: 24, halign: 'right' },
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  if (y > 220) {
    doc.addPage();
    y = 15;
  }

  // Totales a la derecha, monto en letras a la izquierda
  const tx = 130;
  const totales: [string, number][] = [];
  if (c.totalGravada) totales.push(['Op. gravada', c.totalGravada]);
  if (c.totalExonerada) totales.push(['Op. exonerada', c.totalExonerada]);
  if (c.totalInafecta) totales.push(['Op. inafecta', c.totalInafecta]);
  totales.push(['IGV 18 %', c.igv]);
  let yt = y;
  doc.setFontSize(8.5);
  for (const [k, v] of totales) {
    doc.setFont('helvetica', 'normal').setTextColor(...GRIS).text(k, tx, yt);
    doc.setTextColor(...NEGRO).text(`${simbolo} ${dinero(v)}`, W - M, yt, { align: 'right' });
    yt += 4.5;
  }
  doc.setDrawColor(...LINEA).line(tx, yt - 2.5, W - M, yt - 2.5);
  doc.setFont('helvetica', 'bold').setFontSize(10).text('Importe total', tx, yt + 1.5);
  doc.text(`${simbolo} ${dinero(c.total)}`, W - M, yt + 1.5, { align: 'right' });
  yt += 6;

  doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...NEGRO).text('SON:', M, y);
  doc.setFont('helvetica', 'normal').text(doc.splitTextToSize(montoEnLetras(c.total, c.moneda), tx - M - 14) as string[], M + 9, y);
  let yl = y + 8;

  // Detracción: leyenda obligatoria y neto a cobrar
  const det = c.detraccion;
  if (det?.codigo) {
    const bien = DETRACCIONES_CPE.find((d) => d.codigo === det.codigo)?.nombre ?? det.codigo;
    const montoDoc = c.moneda === 'PEN' ? Math.round((c.total * Number(det.porcentaje)) / 100) : Math.round(c.total * Number(det.porcentaje)) / 100;
    const lineas = [
      'Operación sujeta al Sistema de Pago de Obligaciones Tributarias con el Gobierno Central.',
      `Bien o servicio: ${det.codigo} ${bien} · ${det.porcentaje} % · Detracción S/ ${dinero(Number(det.monto))}`,
      `Cuenta del Banco de la Nación: ${det.cuenta ?? ''}`,
      `Neto a cobrar: ${simbolo} ${dinero(c.total - montoDoc)}`,
    ];
    doc.setFontSize(7.8);
    for (const l of lineas) {
      const p = doc.splitTextToSize(l, tx - M - 4) as string[];
      doc.text(p, M, yl);
      yl += 3.6 * p.length;
    }
    yl += 2;
  }

  // Crédito: cuotas
  if (c.formaPago === 'credito' && c.cuotas.length) {
    doc.setFont('helvetica', 'bold').setFontSize(8).text('Cuotas', M, yl);
    doc.setFont('helvetica', 'normal');
    yl += 4;
    c.cuotas.forEach((q, i) => {
      doc.text(`Cuota ${String(i + 1).padStart(3, '0')}: ${simbolo} ${dinero(Number(q.monto))} · vence ${fechaPe(q.fecha)}`, M, yl);
      yl += 3.8;
    });
  }
  if (c.observaciones) {
    doc.setFont('helvetica', 'bold').setFontSize(8).text('Observaciones:', M, yl + 1);
    doc.setFont('helvetica', 'normal').text(doc.splitTextToSize(c.observaciones, tx - M - 26) as string[], M + 23, yl + 1);
    yl += 6;
  }

  // Pie: QR (formato de SUNAT), resumen y estado
  y = Math.max(yt, yl) + 4;
  if (y > 255) {
    doc.addPage();
    y = 15;
  }
  const qrTexto = [empresa.ruc, c.tipo, c.serie, c.numero ?? '', c.igv.toFixed(2), c.total.toFixed(2), fechaPe(c.fechaEmision), c.cliente.tipoDoc, c.cliente.numero, c.hash].join('|') + '|';
  const qr = await QR.toDataURL(qrTexto, { margin: 0, width: 220, errorCorrectionLevel: 'Q' });
  doc.addImage(qr, 'PNG', M, y, 26, 26);
  const vale = c.estado === 'aceptada' || c.estado === 'observada';
  doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS);
  doc.text(
    [
      `Representación impresa de la ${TIPOS_CPE[c.tipo].nombre.toLowerCase()}.`,
      c.hash ? `Resumen (hash): ${c.hash}` : 'Documento aún no enviado a SUNAT.',
      vale ? 'Aceptado por SUNAT. Consulte su validez en www.sunat.gob.pe.' : `Estado: ${c.estado}.`,
    ],
    M + 30,
    y + 5,
  );
  if (!vale) {
    doc.setTextColor(220, 38, 38).setFont('helvetica', 'bold').setFontSize(40);
    doc.text(c.estado === 'anulada' ? 'DE BAJA' : 'SIN VALIDEZ', W / 2, 150, { align: 'center', angle: 30 });
  }
  doc.save(`${TIPOS_CPE[c.tipo].corto} ${id}.pdf`);
}
