import { aHoras } from '../utils/horas';
import { NIVELES, nivelDe, porciento, type DiaInforme, type ResumenPersona } from '../utils/informe-asistencia';

interface FilaPdf {
  nombre: string;
  puesto: number | null;
  r: ResumenPersona;
  dias: DiaInforme[];
}

export interface DatosInformePdf {
  empresa: string;
  ruc: string | null;
  periodo: string;
  archivo: string;
  total: ResumenPersona;
  filas: FilaPdf[];
}

const corta = (f: string) => `${f.slice(8)}/${f.slice(5, 7)}`;

/** Informe general de asistencia en PDF (A4 horizontal): resumen por persona y sus fechas de falta y tardanza. */
export async function descargarInformeAsistencia(x: DatosInformePdf): Promise<void> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();

  doc.setFont('helvetica', 'bold').setFontSize(15).setTextColor(11, 27, 43);
  doc.text('INFORME GENERAL DE ASISTENCIA', 14, 16);
  doc.text(x.periodo, ancho - 14, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(91, 107, 127);
  doc.text(`${x.empresa}${x.ruc ? ` · RUC ${x.ruc}` : ''}`, 14, 22);
  doc.text(
    `Asistencia ${porciento(x.total.asistencia)} · Puntualidad ${porciento(x.total.puntualidad)} · ` +
      `${x.total.tardanzas} tardanzas (${x.total.minutosTarde} min) · ` +
      `${x.total.faltas} faltas sin justificar · ${x.total.justificados} días justificados · ${x.total.comisiones} días en comisión`,
    14,
    28,
  );

  const estilos = { fontSize: 8.5, cellPadding: 1.8, lineColor: [200, 210, 220] as [number, number, number], lineWidth: 0.2 };
  const cabecera = { fillColor: [11, 27, 43] as [number, number, number], textColor: 255 };
  const margen = { left: 14, right: 14, bottom: 14 };
  autoTable(doc, {
    startY: 33,
    theme: 'grid',
    margin: margen,
    styles: estilos,
    headStyles: cabecera,
    head: [['Puesto', 'Trabajador', 'A tiempo', 'Tardanzas', 'Min. tarde', 'Faltas', 'Justif.', 'Comisión', 'Horas', 'Asistencia', 'Puntualidad', 'Nivel']],
    body: x.filas.map((f) => [
      f.puesto ?? '—',
      f.nombre,
      f.r.puntuales,
      f.r.tardanzas,
      f.r.minutosTarde,
      f.r.faltas,
      f.r.justificados,
      f.r.comisiones,
      aHoras(f.r.trabajados),
      porciento(f.r.asistencia),
      porciento(f.r.puntualidad),
      NIVELES[nivelDe(f.r)].nombre,
    ]),
  });

  const conNovedad = x.filas.filter((f) => f.r.faltas || f.r.tardanzas || f.r.justificados || f.r.comisiones);
  if (conNovedad.length) {
    const fechas = (f: FilaPdf, e: DiaInforme['estado']) =>
      f.dias
        .filter((d) => d.estado === e)
        .map((d) => corta(d.fecha) + (d.tardanza ? ` (${d.tardanza} min)` : ''))
        .join(', ') || '—';
    autoTable(doc, {
      theme: 'grid',
      margin: margen,
      styles: estilos,
      headStyles: cabecera,
      head: [['Trabajador', 'Días que faltó', 'Días que llegó tarde', 'Días justificados', 'Comisión / fuera de oficina']],
      body: conNovedad.map((f) => [f.nombre, fechas(f, 'falta'), fechas(f, 'tarde'), fechas(f, 'justificado'), fechas(f, 'comision')]),
      columnStyles: { 0: { cellWidth: 45 } },
    });
  }

  const paginas = doc.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(91, 107, 127);
    doc.text('Puntualidad = días a tiempo entre días que debía trabajar. Los días justificados, domingos y feriados no la bajan.', 14, alto - 7);
    doc.text(`Página ${i} de ${paginas}`, ancho - 14, alto - 7, { align: 'right' });
  }
  doc.save(x.archivo);
}
