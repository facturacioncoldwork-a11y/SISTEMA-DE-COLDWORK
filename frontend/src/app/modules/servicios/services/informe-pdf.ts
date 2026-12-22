import { encajar, logoParaPdf } from '../../../shared/utils/logo-empresa';
import { DOCUMENTO_OC } from '../../logistica/config/documento-oc';
import { ATS, MEDICIONES, TIPOS_SERVICIO } from '../data/catalogos';
import type { Cliente, Equipo, OrdenTrabajo, Tecnico } from '../models/servicios.model';
import { fechaHora, fotosEnOrden, NOMBRE_ETAPA, pasos, unir } from '../utils/informe-texto';
import { calcularParametros } from '../utils/parametros';

/**
 * PDF formal del INFORME TÉCNICO DE SERVICIO (formato COLD WORK).
 * Incluye N.° de informe del año, orden de servicio del cliente, datos del cliente y del equipo,
 * ATS, mediciones, trabajos (paso a paso), repuestos, registro fotográfico con comentarios y firmas. jsPDF se carga solo al generar (no pesa en la app).
 * Las fotos se reducen a 1200 px para que el archivo sea liviano de enviar.
 */

// Azul institucional de COLDWORK (el mismo de los informes reales: azul marino intenso de los
// encabezados de tabla), texto casi negro para el cuerpo y gris para datos secundarios.
const AZUL: [number, number, number] = [26, 45, 110]; // azul marino real de la plantilla
const TINTA: [number, number, number] = [26, 26, 26];
const GRIS: [number, number, number] = [90, 98, 110];

export interface DatosInformePdf {
  orden: OrdenTrabajo;
  cliente?: Cliente;
  equipo?: Equipo;
  tecnicos: Tecnico[];
  empresa: { razonSocial: string; ruc: string | null };
  /** Servicio (expediente) del que salió la orden: proyecto y orden de servicio / OC del cliente. */
  expediente?: { titulo: string; ordenCliente?: { numero: string } };
}

const fechaPe = (iso?: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

/** Imagen (blob: o data:) reducida a JPEG para el PDF. */
async function aJpeg(url: string, maximo = 1200): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(1, maximo / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * escala);
    c.height = Math.round(img.naturalHeight * escala);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/jpeg', 0.82), w: c.width, h: c.height };
  } catch {
    return null;
  }
}


export async function descargarInformePdf(d: DatosInformePdf): Promise<void> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210;
  const H = 297;
  const M = 14;
  const o = d.orden;
  const i = o.informe;

  // ── Encabezado ────────────────────────────────────────────────
  const logo = await logoParaPdf();
  if (logo) {
    const t = encajar(logo, 52, 16);
    doc.addImage(logo.data, 'PNG', M, 10, t.ancho, t.alto, undefined, 'FAST');
  }
  else doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(...AZUL).text('COLD WORK', M, 19);
  doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(...GRIS);
  doc.text(DOCUMENTO_OC.direccion, M, 27);
  doc.text(`CEL: ${DOCUMENTO_OC.celular}`, M, 30.5);

  doc.setTextColor(0, 0, 0).setFont('helvetica', 'bold').setFontSize(13);
  doc.text('INFORME TÉCNICO DE SERVICIO', W - M, 15, { align: 'right' });
  doc.setFontSize(10).text(o.informeNumero ? `N.° ${o.informeNumero} · ${o.numero}` : o.numero, W - M, 21, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(8);
  doc.text(`${d.empresa.razonSocial} · RUC ${d.empresa.ruc ?? DOCUMENTO_OC.ruc}`, W - M, 26, { align: 'right' });
  doc.text(`Fecha: ${fechaPe(i.fin ?? o.fecha)}`, W - M, 30.5, { align: 'right' });
  doc.setDrawColor(...TINTA).setLineWidth(0.5).line(M, 34, W - M, 34);

  let y = 39;
  // El texto que va justo debajo de una barra de título necesita aire (las tablas no: empiezan por arriba)
  let pegadoATitulo = false;
  const bajarDeTitulo = () => {
    if (pegadoATitulo) y += 3.5;
    pegadoATitulo = false;
  };
  // Título de sección estilo documento: texto en negrita y una regla fina debajo (sin barra de color).
  const titulo = (texto: string) => {
    if (y > H - 40) {
      doc.addPage();
      y = 18;
    }
    y += 4;
    doc.setFont('helvetica', 'bold').setFontSize(10.5).setTextColor(...TINTA).text(texto.toUpperCase(), M, y);
    doc.setTextColor(...TINTA);
    y += 6;
    pegadoATitulo = true;
  };
  const tabla = (body: (string | number)[][], head?: string[], anchos?: Record<number, number>) => {
    pegadoATitulo = false;
    autoTable(doc, {
      startY: y,
      head: head ? [head] : undefined,
      body: body.map((f) => f.map(String)),
      margin: { left: M, right: M },
      theme: 'grid',
      styles: { fontSize: 8.3, cellPadding: 1.8, lineColor: [200, 206, 214], lineWidth: 0.2, textColor: [26, 26, 26] },
      headStyles: { fillColor: AZUL, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
      columnStyles: anchos ? Object.fromEntries(Object.entries(anchos).map(([k, w]) => [k, { cellWidth: w }])) : undefined,
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  };
  const subtitulo = (texto: string) => {
    bajarDeTitulo();
    if (y > H - 24) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold').setFontSize(8.8).setTextColor(...TINTA).text(texto, M + 2, y);
    doc.setTextColor(0, 0, 0);
    y += 5;
    pegadoATitulo = false;
  };
  const parrafo = (texto: string) => {
    bajarDeTitulo();
    const lineas = doc.setFont('helvetica', 'normal').setFontSize(8.8).splitTextToSize(texto || '—', W - 2 * M - 4);
    for (const l of lineas) {
      if (y > H - 20) {
        doc.addPage();
        y = 18;
      }
      doc.text(l, M + 2, y);
      y += 4.4;
    }
    y += 2.5;
  };
  /** Una línea del técnico = un paso numerado (con sangría si el paso ocupa varias líneas). */
  const lista = (texto: string) => {
    const items = pasos(texto);
    if (items.length < 2) return parrafo(items[0] ?? '');
    bajarDeTitulo();
    doc.setFont('helvetica', 'normal').setFontSize(8.8);
    items.forEach((item, n) => {
      const lineas = doc.splitTextToSize(item, W - 2 * M - 10) as string[];
      lineas.forEach((l, k) => {
        if (y > H - 20) {
          doc.addPage();
          y = 18;
        }
        if (k === 0) doc.text(`${n + 1}.`, M + 2, y);
        doc.text(l, M + 8, y);
        y += 4.4;
      });
      y += 0.8;
    });
    y += 1.7;
  };

  // ── Párrafo de presentación (como en los informes reales) ─────
  y += 1;
  parrafo(
    `Mediante el presente documento, ${d.empresa.razonSocial} informa a ${unir(d.cliente?.razonSocial)} sobre los ` +
      `trabajos de ${TIPOS_SERVICIO[o.tipo].nombre.toLowerCase()} realizados` +
      `${d.expediente?.titulo ? ` en el marco de «${d.expediente.titulo}»` : ''}, de acuerdo con el detalle siguiente:`,
  );

  // ── 1. Datos del servicio ─────────────────────────────────────
  titulo('1. DATOS DEL SERVICIO');
  tabla(
    [
      ['Cliente', unir(d.cliente?.razonSocial), 'RUC', unir(d.cliente?.ruc)],
      ['Dirección', unir(d.cliente?.direccion), 'Contacto', unir(d.cliente?.contacto)],
      ['Orden de servicio', unir(d.expediente?.ordenCliente?.numero), 'Proyecto', unir(d.expediente?.titulo)],
      ['Tipo de servicio', TIPOS_SERVICIO[o.tipo].nombre, 'Técnicos', unir(d.tecnicos.map((t) => t.nombre).join(', '))],
      ['Inicio', fechaHora(i.inicio), 'Fin', fechaHora(i.fin)],
      ['Equipo', unir(d.equipo?.tipo, d.equipo?.codigo), 'Marca / modelo', unir(d.equipo?.marca, d.equipo?.modelo)],
      ['N.° de serie', unir(d.equipo?.serie), 'Ubicación', unir(d.equipo?.ubicacion)],
      ['Refrigerante', unir(d.equipo?.refrigerante), 'Capacidad', unir(d.equipo?.capacidad)],
    ],
    undefined,
    { 0: 30, 1: 62, 2: 28 },
  );
  doc.setFont('helvetica', 'bold').setFontSize(8.5).text('Reporte del cliente:', M + 2, y);
  y += 4.5;
  parrafo(o.descripcion);

  // ── 2. Seguridad ──────────────────────────────────────────────
  titulo('2. ANÁLISIS DE TRABAJO SEGURO (ATS)');
  tabla(ATS.map((a) => [a.texto, i.ats[a.clave] ? 'Sí' : 'No']), ['Verificación', 'Cumple'], { 1: 22 });

  // ── 3. Diagnóstico y mediciones ───────────────────────────────
  titulo('3. DIAGNÓSTICO Y MEDICIONES');
  tabla(
    i.mediciones.map((m) => {
      const def = MEDICIONES.find((x) => x.clave === m.clave);
      return [def?.nombre ?? m.clave, m.valor === null ? '—' : `${m.valor} ${def?.unidad ?? ''}`];
    }),
    ['Medición', 'Valor'],
    { 1: 40 },
  );
  const parametros = calcularParametros(i.mediciones);
  if (parametros.length) {
    subtitulo('Parámetros de operación (calculados)');
    tabla(parametros.map((p) => [p.nombre, p.valor, p.detalle]), ['Parámetro', 'Valor', 'Cómo se calcula'], { 1: 32, 2: 60 });
  }
  doc.setFont('helvetica', 'bold').setFontSize(8.5).text('Diagnóstico:', M + 2, y);
  y += 4.5;
  parrafo(i.diagnostico);

  // ── 4. Trabajos realizados ────────────────────────────────────
  titulo('4. TRABAJOS REALIZADOS');
  const areas = (i.areas ?? []).filter((a) => a.nombre.trim() || a.detalle.trim());
  if (areas.length) {
    areas.forEach((a) => {
      subtitulo(a.nombre.trim() || 'Área');
      lista(a.detalle);
    });
    if (i.trabajos.trim()) {
      subtitulo('Notas generales');
      lista(i.trabajos);
    }
  } else {
    lista(i.trabajos);
  }
  // Cuadros técnicos (megado/aislamiento, resistencias, amperaje…): solo los que tengan algún dato
  for (const c of i.cuadros ?? []) {
    if (!c.filas.some((f) => f.some((v) => v.trim()))) continue;
    subtitulo(c.titulo.trim() || 'Cuadro técnico');
    tabla(c.filas, c.columnas);
  }
  if (i.repuestos.length) tabla(i.repuestos.map((r, n) => [n + 1, r.descripcion, `${r.cantidad} ${r.unidad}`]), ['N.°', 'Repuesto / material', 'Cantidad'], { 0: 12, 2: 28 });
  tabla(
    [
      ['Refrigerante cargado', i.gasCargadoKg === null ? '—' : `${i.gasCargadoKg} kg`],
      ['Refrigerante recuperado', i.gasRecuperadoKg === null ? '—' : `${i.gasRecuperadoKg} kg`],
      ['Estado final del equipo', i.equipoOperativo === null ? '—' : i.equipoOperativo ? 'OPERATIVO' : 'INOPERATIVO'],
    ],
    undefined,
    { 0: 60 },
  );

  // ── 5. Registro fotográfico ───────────────────────────────────
  if (i.fotos.length) {
    titulo('5. REGISTRO FOTOGRÁFICO');
    pegadoATitulo = false;
    // 3 por fila, en el orden del servicio, sin deformarlas (las verticales van centradas) y con su comentario debajo
    const ancho = (W - 2 * M - 8) / 3;
    const ALTO_MAX = 60;
    const cargadas = await Promise.all(fotosEnOrden(i.fotos).map(async (f) => ({ f, img: await aJpeg(f.url) })));
    const celdas = cargadas.flatMap(({ f, img }) => {
      if (!img) return [];
      const escala = Math.min(ancho / img.w, ALTO_MAX / img.h);
      const nota = f.nota?.trim();
      doc.setFont('helvetica', 'normal').setFontSize(7.5);
      const pie = (doc.splitTextToSize(nota ? `${NOMBRE_ETAPA[f.etapa]} · ${nota}` : NOMBRE_ETAPA[f.etapa], ancho) as string[]).slice(0, 3);
      return [{ img, w: img.w * escala, h: img.h * escala, pie }];
    });
    for (let k = 0; k < celdas.length; k += 3) {
      const fila = celdas.slice(k, k + 3);
      const altoFila = Math.max(...fila.map((c) => c.h + 2 + c.pie.length * 3.3)) + 5;
      if (y + altoFila > H - 18) {
        doc.addPage();
        y = 18;
      }
      fila.forEach((c, col) => {
        const x = M + col * (ancho + 4);
        const ix = x + (ancho - c.w) / 2;
        doc.addImage(c.img.data, 'JPEG', ix, y, c.w, c.h, undefined, 'FAST');
        // Borde fino alrededor de la foto (como en los informes reales)
        doc.setDrawColor(200, 206, 214).setLineWidth(0.2).rect(ix, y, c.w, c.h);
        doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS);
        c.pie.forEach((l, n) => doc.text(l, x + ancho / 2, y + c.h + 3.5 + n * 3.3, { align: 'center' }));
      });
      doc.setTextColor(0, 0, 0);
      y += altoFila;
    }
  }

  // ── 6. Recomendaciones y conformidad ──────────────────────────
  titulo(`${i.fotos.length ? 6 : 5}. RECOMENDACIONES Y CONFORMIDAD`);
  lista(i.recomendaciones);
  if (y > H - 55) {
    doc.addPage();
    y = 20;
  }
  y += 18;
  const mitad = (W - 2 * M) / 2;
  if (i.firmaCliente) doc.addImage(i.firmaCliente, 'PNG', M + mitad + 10, y - 22, mitad - 20, 20, undefined, 'FAST');
  doc.setDrawColor(0, 0, 0).setLineWidth(0.3);
  doc.line(M + 8, y, M + mitad - 8, y);
  doc.line(M + mitad + 8, y, W - M - 8, y);
  doc.setFont('helvetica', 'bold').setFontSize(8);
  doc.text(d.tecnicos[0]?.nombre ?? 'Técnico responsable', M + mitad / 2, y + 4, { align: 'center' });
  doc.text(i.firmaNombre || 'Cliente', M + mitad * 1.5, y + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS);
  doc.text('Técnico responsable · COLD WORK', M + mitad / 2, y + 8, { align: 'center' });
  doc.text(`Conformidad del cliente${i.firmaDni ? ` · DNI ${i.firmaDni}` : ''}`, M + mitad * 1.5, y + 8, { align: 'center' });

  // ── Marca de agua y pie de página ─────────────────────────────
  const paginas = doc.getNumberOfPages();
  const marca = logo ? encajar(logo, 120, 65) : null;
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    // Marca de agua tenue del logo, centrada (como en los informes reales)
    if (logo && marca) {
      try {
        const g = doc as unknown as { GState?: new (o: { opacity: number }) => unknown; setGState?: (s: unknown) => void };
        if (g.GState && g.setGState) {
          doc.saveGraphicsState();
          g.setGState(new g.GState({ opacity: 0.05 }));
          doc.addImage(logo.data, 'PNG', (W - marca.ancho) / 2, (H - marca.alto) / 2, marca.ancho, marca.alto, undefined, 'FAST');
          doc.restoreGraphicsState();
        }
      } catch {
        /* si el visor no soporta opacidad, sin marca de agua */
      }
    }
    doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(...GRIS);
    doc.text(`${o.informeNumero ? `Informe N.° ${o.informeNumero} · ` : ''}${o.numero} · ${d.empresa.razonSocial}`, M, H - 8);
    doc.text(`Página ${p} de ${paginas}`, W - M, H - 8, { align: 'right' });
  }

  doc.save(`informe-tecnico-${o.informeNumero ?? o.numero}.pdf`);
}
