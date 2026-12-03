import type { CellInput } from 'jspdf-autotable';
import { encajar, logoParaPdf } from '../../../shared/utils/logo-empresa';
import { DOCUMENTOS, DOCUMENTOS_REL, MODALIDADES, MOTIVOS, UNIDADES_SUNAT, type Guia } from './guias-api.service';

/** Representación impresa de la Guía de Remisión Electrónica Remitente (A4). */
export interface DatosPdfGuia {
  guia: Guia;
  empresa: { razonSocial: string; ruc: string; direccion: string };
}

const NEGRO: [number, number, number] = [15, 23, 42];
const GRIS: [number, number, number] = [100, 116, 139];
const LINEA: [number, number, number] = [203, 213, 225];
const fechaPe = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
const num = (n: number, d = 2) => n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });

export async function pdfGuia({ guia: g, empresa }: DatosPdfGuia) {
  const [{ jsPDF }, { autoTable }, QR, logo] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('qrcode'), logoParaPdf()]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 12;
  const id = `${g.serie}-${String(g.numero).padStart(8, '0')}`;

  // Cabecera: logo y datos del emisor | recuadro con RUC y número
  if (logo) {
    const t = encajar(logo, 50, 18);
    doc.addImage(logo.data, 'PNG', M, 10, t.ancho, t.alto, undefined, 'FAST');
  }
  doc.setTextColor(...NEGRO).setFont('helvetica', 'bold').setFontSize(10).text(empresa.razonSocial, M, 34);
  doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS);
  doc.text(doc.splitTextToSize(empresa.direccion || '', 110) as string[], M, 38.5);

  const bx = 135;
  doc.setDrawColor(...NEGRO).setLineWidth(0.4).rect(bx, 10, W - M - bx, 28);
  doc.setTextColor(...NEGRO).setFont('helvetica', 'bold').setFontSize(10.5).text(`R.U.C. ${empresa.ruc}`, (bx + W - M) / 2, 17, { align: 'center' });
  doc.setFontSize(9).text(['GUÍA DE REMISIÓN', 'ELECTRÓNICA REMITENTE'], (bx + W - M) / 2, 23, { align: 'center' });
  doc.setFontSize(11).text(id, (bx + W - M) / 2, 34, { align: 'center' });

  // Datos del traslado
  const filaDatos = (pares: [string, string][], y: number) => {
    let x = M;
    const ancho = (W - 2 * M) / pares.length;
    for (const [k, v] of pares) {
      doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS).text(k, x, y);
      doc.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor(...NEGRO).text(doc.splitTextToSize(v || '—', ancho - 3) as string[], x, y + 4);
      x += ancho;
    }
  };
  let y = 50;
  filaDatos(
    [
      ['Fecha de emisión', fechaPe(g.fechaEmision)],
      ['Inicio del traslado', fechaPe(g.fechaTraslado)],
      ['Motivo', `${MOTIVOS[g.motivo] ?? g.motivo}${g.motivo === '13' && g.motivoDetalle ? ': ' + g.motivoDetalle : ''}`],
      ['Peso bruto total', `${num(g.peso, 3)} ${g.unidadPeso === 'TNE' ? 't' : 'kg'}${g.bultos ? ` · ${g.bultos} bulto(s)` : ''}`],
    ],
    y,
  );
  y += 13;

  const bloque = (titulo: string, lineas: string[], x: number, ancho: number, y0: number) => {
    doc.setFillColor(241, 245, 249).rect(x, y0, ancho, 5.5, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(8).setTextColor(...NEGRO).text(titulo, x + 2, y0 + 3.8);
    doc.setFont('helvetica', 'normal').setFontSize(8.3);
    let yy = y0 + 9.5;
    for (const l of lineas) {
      const partes = doc.splitTextToSize(l, ancho - 4) as string[];
      doc.text(partes, x + 2, yy);
      yy += 4 * partes.length;
    }
    return yy;
  };
  const mitad = (W - 2 * M - 4) / 2;
  const d = g.destinatario;
  const y1 = bloque('DESTINATARIO', [d.nombre, `${DOCUMENTOS[d.tipoDoc] ?? 'Doc.'} ${d.numero}`], M, mitad, y);
  const rel = g.documentoRel?.numero ? [`${DOCUMENTOS_REL[g.documentoRel.tipo ?? ''] ?? 'Documento'} ${g.documentoRel.numero}`] : ['—'];
  const y2 = bloque('DOCUMENTO RELACIONADO', rel, M + mitad + 4, mitad, y);
  y = Math.max(y1, y2) + 2;

  const dir = (p: Guia['partida']) => [p.direccion, `Ubigeo ${p.ubigeo}${p.establecimiento ? ` · Establecimiento ${p.establecimiento}` : ''}`];
  const y3 = bloque('PUNTO DE PARTIDA', dir(g.partida), M, mitad, y);
  const y4 = bloque('PUNTO DE LLEGADA', dir(g.llegada), M + mitad + 4, mitad, y);
  y = Math.max(y3, y4) + 2;

  const transporte: string[] = [MODALIDADES[g.modalidad]];
  if (g.modalidad === '01') {
    transporte.push(`Transportista: ${g.transportista.nombre ?? ''} · RUC ${g.transportista.ruc ?? ''}${g.transportista.mtc ? ` · MTC ${g.transportista.mtc}` : ''}`);
  } else if (g.vehiculoM1l) {
    transporte.push('Traslado en vehículo de categoría M1 o L');
  } else {
    const c = g.conductor;
    transporte.push(`Vehículo: placa ${g.vehiculo.placa ?? ''}`);
    transporte.push(`Conductor: ${c.nombres ?? ''} ${c.apellidos ?? ''} · ${DOCUMENTOS[c.tipoDoc ?? ''] ?? 'Doc.'} ${c.numero ?? ''} · Licencia ${c.licencia ?? ''}`);
  }
  y = bloque('DATOS DEL TRANSPORTE', transporte, M, W - 2 * M, y) + 2;

  const filas: CellInput[][] = g.items.map((it, i) => [String(i + 1), it.codigo || '', it.descripcion, UNIDADES_SUNAT[it.unidad] ?? it.unidad, num(it.cantidad, 4)]);
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    theme: 'grid',
    head: [['N.°', 'Código', 'Descripción', 'Unidad', 'Cantidad']],
    body: filas,
    styles: { fontSize: 8, cellPadding: 1.4, lineColor: LINEA, lineWidth: 0.15, textColor: NEGRO },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 1: { cellWidth: 24 }, 3: { cellWidth: 26 }, 4: { cellWidth: 22, halign: 'right' } },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  if (g.observaciones) {
    doc.setFont('helvetica', 'bold').setFontSize(8).text('Observaciones:', M, y);
    doc.setFont('helvetica', 'normal').text(doc.splitTextToSize(g.observaciones, W - 2 * M - 26) as string[], M + 24, y);
    y += 8;
  }

  // Pie: código QR, resumen (hash) y estado en SUNAT
  if (y > 245) {
    doc.addPage();
    y = 15;
  }
  const qrTexto = g.sunatEnlace || [empresa.ruc, '09', g.serie, g.numero, fechaPe(g.fechaEmision), d.tipoDoc, d.numero, g.hash].join('|');
  const qr = await QR.toDataURL(qrTexto, { margin: 0, width: 220, errorCorrectionLevel: 'M' });
  doc.addImage(qr, 'PNG', M, y, 28, 28);
  doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS);
  const pie = [
    'Representación impresa de la Guía de Remisión Electrónica Remitente.',
    g.hash ? `Resumen (hash): ${g.hash}` : 'Documento aún no enviado a SUNAT.',
    g.estado === 'aceptada' ? `Aceptada por SUNAT${g.sunatCodigo && g.sunatCodigo !== '0' ? ` (código ${g.sunatCodigo})` : ''}.` : `Estado: ${g.estado}.`,
    'Puede verificarla en www.sunat.gob.pe.',
  ];
  doc.text(pie, M + 32, y + 5);
  if (g.estado !== 'aceptada') {
    doc.setTextColor(220, 38, 38).setFont('helvetica', 'bold').setFontSize(40);
    doc.text(g.estado === 'anulada' ? 'ANULADA' : 'SIN VALIDEZ', W / 2, 150, { align: 'center', angle: 30 });
  }
  doc.save(`Guía ${id}.pdf`);
}
