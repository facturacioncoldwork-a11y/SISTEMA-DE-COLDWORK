import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IBorderOptions,
} from 'docx';
import { logoParaPdf } from '../../../shared/utils/logo-empresa';
import { DOCUMENTO_OC } from '../../logistica/config/documento-oc';
import { ATS, MEDICIONES, TIPOS_SERVICIO } from '../data/catalogos';
import { fechaHora, fotosEnOrden, NOMBRE_ETAPA, pasos, unir } from '../utils/informe-texto';
import { calcularParametros } from '../utils/parametros';
import type { DatosInformePdf } from './informe-pdf';

/**
 * Word (.docx) del INFORME TÉCNICO DE SERVICIO (mismo formato y contenido que el PDF).
 * Queda editable en Word por si el cliente o la oficina quiere ajustar algo antes de enviarlo.
 * La librería `docx` se carga sola al generar (no pesa en la app) y las fotos se reducen a 1000 px.
 */

// Paleta sobria de documento (sin barras de color tipo "IA"): azul marino apagado solo para
// títulos y reglas, gris para datos secundarios, gris muy tenue para celdas de etiqueta.
const AZUL = '1A2D6E'; // azul institucional: SOLO en encabezados de tabla
const TINTA = '1A1A1A'; // negro de documento: títulos y texto
const GRIS = '5A626E';
const FONDO = 'F2F4F6';
const LINEA = 'C8CED6';

const fechaPe = (iso?: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

const borde: IBorderOptions = { style: BorderStyle.SINGLE, size: 2, color: LINEA };
const bordesTabla = { top: borde, bottom: borde, left: borde, right: borde, insideHorizontal: borde, insideVertical: borde };
const SIN_BORDE: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const sinBordes = { top: SIN_BORDE, bottom: SIN_BORDE, left: SIN_BORDE, right: SIN_BORDE, insideHorizontal: SIN_BORDE, insideVertical: SIN_BORDE };

/** Medidas (px) de una imagen dataURL, para escalar los anexos en el Word. */
async function medidasImg(dataUrl: string): Promise<{ w: number; h: number }> {
  try {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    return { w: img.naturalWidth || 620, h: img.naturalHeight || 877 };
  } catch {
    return { w: 620, h: 877 };
  }
}

/** data URL → bytes para incrustar la imagen en el Word. */
function aBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

/** Imagen (blob:/data:/url) reducida a JPEG, con sus bytes y tamaño para el Word. */
async function imagen(url: string, maximo = 1000): Promise<{ bytes: Uint8Array; w: number; h: number } | null> {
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
    return { bytes: aBytes(c.toDataURL('image/jpeg', 0.82)), w: c.width, h: c.height };
  } catch {
    return null;
  }
}

// ── Bloques de texto ──────────────────────────────────────────────
/** Título de sección estilo documento formal: negrita azul, solo peso y espacio (sin línea). */
const barra = (texto: string) =>
  new Paragraph({
    spacing: { before: 260, after: 90 },
    children: [new TextRun({ text: texto.toUpperCase(), bold: true, color: TINTA, size: 21 })],
  });

const subtitulo = (texto: string) =>
  new Paragraph({ spacing: { before: 120, after: 40 }, children: [new TextRun({ text: texto, bold: true, color: TINTA, size: 18 })] });

const parrafo = (texto: string) =>
  new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: texto || '—', size: 18 })] });

const etiqueta = (label: string, texto: string) =>
  new Paragraph({
    spacing: { before: 60, after: 40 },
    children: [new TextRun({ text: `${label} `, bold: true, size: 18 }), new TextRun({ text: texto || '—', size: 18 })],
  });

/** Una línea del técnico = un paso numerado. Si solo hay una, va como párrafo. */
function lista(texto: string): Paragraph[] {
  const items = pasos(texto);
  if (items.length < 2) return [parrafo(items[0] ?? '')];
  return items.map(
    (item, n) =>
      new Paragraph({
        spacing: { after: 30 },
        indent: { left: 240, hanging: 240 },
        children: [new TextRun({ text: `${n + 1}.  `, bold: true, size: 18 }), new TextRun({ text: item, size: 18 })],
      }),
  );
}

// ── Tablas ────────────────────────────────────────────────────────
function celda(texto: string, opts: { encabezado?: boolean; cabeceraAzul?: boolean; ancho?: number; negrita?: boolean } = {}): TableCell {
  const fill = opts.cabeceraAzul ? AZUL : opts.encabezado ? FONDO : undefined;
  return new TableCell({
    width: opts.ancho ? { size: opts.ancho, type: WidthType.PERCENTAGE } : undefined,
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
    children: [
      new Paragraph({
        alignment: opts.cabeceraAzul ? AlignmentType.CENTER : undefined,
        children: [new TextRun({ text: texto, bold: opts.cabeceraAzul || opts.encabezado || opts.negrita, size: 17, color: opts.cabeceraAzul ? 'FFFFFF' : undefined })],
      }),
    ],
  });
}

function tabla(filas: string[][], encabezados?: string[], anchos?: number[]): Table {
  const fila = (valores: string[], cabeceraAzul = false) =>
    new TableRow({
      tableHeader: cabeceraAzul,
      children: valores.map((v, i) => celda(v, { cabeceraAzul, ancho: anchos?.[i] })),
    });
  const rows = [...(encabezados ? [fila(encabezados, true)] : []), ...filas.map((f) => fila(f.map((x) => String(x))))];
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: bordesTabla, rows });
}

/** Tabla de "etiqueta / valor" en dos pares por fila (como el bloque Datos del servicio del PDF). */
function tablaDatos(pares: [string, string][]): Table {
  const rows: TableRow[] = [];
  for (let k = 0; k < pares.length; k += 2) {
    const izq = pares[k];
    const der = pares[k + 1];
    rows.push(
      new TableRow({
        children: [
          celda(izq[0], { ancho: 18, negrita: true, encabezado: true }),
          celda(izq[1], { ancho: 32 }),
          celda(der ? der[0] : '', { ancho: 18, negrita: true, encabezado: !!der }),
          celda(der ? der[1] : '', { ancho: 32 }),
        ],
      }),
    );
  }
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: bordesTabla, rows });
}

// ── Portada (imagen de página completa, igual que el PDF) ─────────
function cargarImg(url: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = url;
  });
}
function hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number) {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 90);
    const x = cx + R * Math.cos(a);
    const y = cy + R * Math.sin(a);
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Compone la portada (membrete + título + collage hexagonal de fotos sobre azul marino) como un PNG tamaño A4. */
async function portadaPng(d: DatosInformePdf, logoData: string | null, urls: string[], cw: number, ch: number): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  const mm = ch / 297;
  const pt = (p: number) => Math.round(p * 0.3527 * mm);
  const M = 14 * mm;
  const o = d.orden;
  const i = o.informe;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  const y0 = 34 * mm;
  ctx.fillStyle = '#1a2d6e';
  ctx.fillRect(0, y0, cw, ch - y0);

  // Logo (membrete)
  if (logoData) {
    const lg = await cargarImg(logoData);
    if (lg) {
      const esc = Math.min((58 * mm) / lg.naturalWidth, (18 * mm) / lg.naturalHeight);
      ctx.drawImage(lg, M, 7 * mm, lg.naturalWidth * esc, lg.naturalHeight * esc);
    }
  }
  // Datos de la empresa (derecha)
  ctx.fillStyle = '#3c424e';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${pt(8)}px Arial`;
  ctx.fillText(`R. SOCIAL: ${d.empresa.razonSocial}`, cw - M, 12 * mm);
  ctx.fillText(`RUC: ${d.empresa.ruc ?? DOCUMENTO_OC.ruc}`, cw - M, 17 * mm);
  ctx.fillText(`EMAIL: ${DOCUMENTO_OC.email}`, cw - M, 22 * mm);

  // Título y datos del servicio
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold ${pt(27)}px Arial`;
  ctx.fillText('INFORME TÉCNICO', M, (y0 + 22 * mm));
  ctx.fillText('DE SERVICIO', M, (y0 + 34 * mm));
  ctx.font = `${pt(12)}px Arial`;
  ctx.fillText(o.informeNumero ? `N.° ${o.informeNumero} · ${o.numero}` : o.numero, M, y0 + 47 * mm);
  ctx.fillStyle = '#cfd6ea';
  ctx.font = `${pt(10)}px Arial`;
  let yy = y0 + 59 * mm;
  const linea = (t: string) => {
    if (t && t.trim() && t.trim() !== '—') {
      ctx.fillText(t, M, yy);
      yy += 6 * mm;
    }
  };
  linea(unir(d.cliente?.razonSocial));
  linea(unir(d.equipo?.tipo, d.equipo?.codigo));
  linea(d.equipo?.ubicacion ? `Ubicación: ${d.equipo.ubicacion}` : '');
  linea(`Fecha: ${fechaPe(i.fin ?? o.fecha)}`);

  // Collage hexagonal en la parte inferior
  const yStart = (34 + 90) * mm;
  const imgs = (await Promise.all(urls.map((u) => cargarImg(u)))).filter((x): x is HTMLImageElement => !!x);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, yStart, cw, ch - yStart);
  ctx.clip();
  const R = cw * 0.16;
  const hexW = Math.sqrt(3) * R;
  const sep = cw * 0.006;
  let fila = 0;
  let ip = 0;
  for (let cy = yStart + R * 0.5; cy < ch + R; cy += 1.5 * R, fila++) {
    const off = fila % 2 === 0 ? 0 : hexW / 2;
    for (let cx = off; cx < cw + hexW; cx += hexW) {
      const r = R - sep;
      ctx.save();
      hexPath(ctx, cx, cy, r);
      ctx.clip();
      if (imgs.length) {
        const img = imgs[ip % imgs.length];
        ip++;
        const bw = Math.sqrt(3) * r;
        const bh = 2 * r;
        const e = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
        ctx.drawImage(img, cx - (img.naturalWidth * e) / 2, cy - (img.naturalHeight * e) / 2, img.naturalWidth * e, img.naturalHeight * e);
        ctx.fillStyle = 'rgba(16,28,74,0.14)';
        ctx.fillRect(cx - bw, cy - bh, bw * 2, bh * 2);
      } else {
        ctx.fillStyle = '#243a86';
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      }
      ctx.restore();
      ctx.save();
      hexPath(ctx, cx, cy, r);
      ctx.lineWidth = Math.max(1.5, cw * 0.0025);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
  return canvas.toDataURL('image/png');
}

export async function descargarInformeDocx(d: DatosInformePdf): Promise<void> {
  const o = d.orden;
  const i = o.informe;
  const hijos: (Paragraph | Table)[] = [];

  // ── Encabezado ────────────────────────────────────────────────
  const logo = await logoParaPdf();
  const encabezadoIzq: (ImageRun | TextRun)[] = [];
  if (logo) {
    const bytes = aBytes(logo.data);
    const escala = Math.min(150 / logo.ancho, 48 / logo.alto);
    encabezadoIzq.push(new ImageRun({ type: 'png', data: bytes, transformation: { width: Math.round(logo.ancho * escala), height: Math.round(logo.alto * escala) } }));
  } else {
    encabezadoIzq.push(new TextRun({ text: 'COLD WORK', bold: true, color: AZUL, size: 32 }));
  }
  hijos.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: sinBordes,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              margins: { top: 20, bottom: 20, left: 0, right: 0 },
              children: [
                new Paragraph({ children: encabezadoIzq }),
                new Paragraph({ children: [new TextRun({ text: DOCUMENTO_OC.direccion, color: GRIS, size: 14 })] }),
                new Paragraph({ children: [new TextRun({ text: `CEL: ${DOCUMENTO_OC.celular}`, color: GRIS, size: 14 })] }),
              ],
            }),
            new TableCell({
              width: { size: 50, type: WidthType.PERCENTAGE },
              margins: { top: 20, bottom: 20, left: 0, right: 0 },
              children: [
                new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: 'INFORME TÉCNICO DE SERVICIO', bold: true, size: 24 })] }),
                new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: o.informeNumero ? `N.° ${o.informeNumero} · ${o.numero}` : o.numero, size: 20 })] }),
                new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `${d.empresa.razonSocial} · RUC ${d.empresa.ruc ?? DOCUMENTO_OC.ruc}`, size: 16 })] }),
                new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `Fecha: ${fechaPe(i.fin ?? o.fecha)}`, size: 16 })] }),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  // ── Párrafo de presentación (como en los informes reales) ─────
  hijos.push(
    new Paragraph({
      spacing: { before: 160, after: 60 },
      alignment: AlignmentType.JUSTIFIED,
      children: [
        new TextRun({
          text:
            `Mediante el presente documento, ${d.empresa.razonSocial} informa a ${unir(d.cliente?.razonSocial)} sobre los ` +
            `trabajos de ${TIPOS_SERVICIO[o.tipo].nombre.toLowerCase()} realizados` +
            `${d.expediente?.titulo ? ` en el marco de «${d.expediente.titulo}»` : ''}, de acuerdo con el detalle siguiente:`,
          size: 18,
        }),
      ],
    }),
  );

  // ── 1. Datos del servicio ─────────────────────────────────────
  hijos.push(barra('1. DATOS DEL SERVICIO'));
  hijos.push(
    tablaDatos([
      ['Cliente', unir(d.cliente?.razonSocial)],
      ['RUC', unir(d.cliente?.ruc)],
      ['Dirección', unir(d.cliente?.direccion)],
      ['Contacto', unir(d.cliente?.contacto)],
      ['Orden de servicio', unir(d.expediente?.ordenCliente?.numero)],
      ['Proyecto', unir(d.expediente?.titulo)],
      ['Tipo de servicio', TIPOS_SERVICIO[o.tipo].nombre],
      ['Técnicos', unir(d.tecnicos.map((t) => t.nombre).join(', '))],
      ['Inicio', fechaHora(i.inicio)],
      ['Fin', fechaHora(i.fin)],
      ['Equipo', unir(d.equipo?.tipo, d.equipo?.codigo)],
      ['Marca / modelo', unir(d.equipo?.marca, d.equipo?.modelo)],
      ['N.° de serie', unir(d.equipo?.serie)],
      ['Ubicación', unir(d.equipo?.ubicacion)],
      ['Refrigerante', unir(d.equipo?.refrigerante)],
      ['Capacidad', unir(d.equipo?.capacidad)],
    ]),
  );
  hijos.push(etiqueta('Reporte del cliente:', o.descripcion));

  // ── 2. Seguridad (ATS) ────────────────────────────────────────
  hijos.push(barra('2. ANÁLISIS DE TRABAJO SEGURO (ATS)'));
  hijos.push(tabla(ATS.map((a) => [a.texto, i.ats[a.clave] ? 'Sí' : 'No']), ['Verificación', 'Cumple'], [80, 20]));

  // ── 3. Diagnóstico y mediciones ───────────────────────────────
  hijos.push(barra('3. DIAGNÓSTICO Y MEDICIONES'));
  hijos.push(
    tabla(
      i.mediciones.map((m) => {
        const def = MEDICIONES.find((x) => x.clave === m.clave);
        return [def?.nombre ?? m.clave, m.valor === null ? '—' : `${m.valor} ${def?.unidad ?? ''}`];
      }),
      ['Medición', 'Valor'],
      [70, 30],
    ),
  );
  const parametros = calcularParametros(i.mediciones);
  if (parametros.length) {
    hijos.push(subtitulo('Parámetros de operación (calculados)'));
    hijos.push(tabla(parametros.map((p) => [p.nombre, p.valor, p.detalle]), ['Parámetro', 'Valor', 'Cómo se calcula'], [34, 22, 44]));
  }
  hijos.push(etiqueta('Diagnóstico:', i.diagnostico));

  // ── 4. Trabajos realizados ────────────────────────────────────
  hijos.push(barra('4. TRABAJOS REALIZADOS'));
  const areas = (i.areas ?? []).filter((a) => a.nombre.trim() || a.detalle.trim());
  if (areas.length) {
    for (const a of areas) {
      hijos.push(subtitulo(a.nombre.trim() || 'Área'));
      hijos.push(...lista(a.detalle));
    }
    if (i.trabajos.trim()) {
      hijos.push(subtitulo('Notas generales'));
      hijos.push(...lista(i.trabajos));
    }
  } else {
    hijos.push(...lista(i.trabajos));
  }
  for (const c of i.cuadros ?? []) {
    if (!c.filas.some((f) => f.some((v) => v.trim()))) continue;
    hijos.push(subtitulo(c.titulo.trim() || 'Cuadro técnico'));
    hijos.push(tabla(c.filas, c.columnas));
  }
  if (i.repuestos.length) {
    hijos.push(subtitulo('Repuestos y materiales'));
    hijos.push(tabla(i.repuestos.map((r, n) => [String(n + 1), r.descripcion, `${r.cantidad} ${r.unidad}`]), ['N.°', 'Repuesto / material', 'Cantidad'], [10, 70, 20]));
  }
  hijos.push(
    tabla([
      ['Refrigerante cargado', i.gasCargadoKg === null ? '—' : `${i.gasCargadoKg} kg`],
      ['Refrigerante recuperado', i.gasRecuperadoKg === null ? '—' : `${i.gasRecuperadoKg} kg`],
      ['Estado final del equipo', i.equipoOperativo === null ? '—' : i.equipoOperativo ? 'OPERATIVO' : 'INOPERATIVO'],
    ], undefined, [55, 45]),
  );

  // ── 5. Registro fotográfico ───────────────────────────────────
  if (i.fotos.length) {
    hijos.push(barra(`${i.fotos.length ? 5 : 5}. REGISTRO FOTOGRÁFICO`));
    const ANCHO = 215; // px por celda (3 por fila)
    const ALTO = 165;
    const cargadas = (await Promise.all(fotosEnOrden(i.fotos).map(async (f) => ({ f, img: await imagen(f.url) })))).filter((x) => x.img);
    const celdasFoto = cargadas.map(({ f, img }) => {
      const escala = Math.min(ANCHO / img!.w, ALTO / img!.h);
      const nota = f.nota?.trim();
      return new TableCell({
        width: { size: 33, type: WidthType.PERCENTAGE },
        margins: { top: 40, bottom: 40, left: 40, right: 40 },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            border: {
              top: { style: BorderStyle.SINGLE, size: 4, color: LINEA },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: LINEA },
              left: { style: BorderStyle.SINGLE, size: 4, color: LINEA },
              right: { style: BorderStyle.SINGLE, size: 4, color: LINEA },
            },
            children: [new ImageRun({ type: 'jpg', data: img!.bytes, transformation: { width: Math.round(img!.w * escala), height: Math.round(img!.h * escala) } })],
          }),
          new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 30 }, children: [new TextRun({ text: nota ? `${NOMBRE_ETAPA[f.etapa]} · ${nota}` : NOMBRE_ETAPA[f.etapa], color: GRIS, size: 14 })] }),
        ],
      });
    });
    const filasFoto: TableRow[] = [];
    for (let k = 0; k < celdasFoto.length; k += 3) {
      const grupo = celdasFoto.slice(k, k + 3);
      while (grupo.length < 3) grupo.push(new TableCell({ width: { size: 33, type: WidthType.PERCENTAGE }, children: [new Paragraph('')] }));
      filasFoto.push(new TableRow({ children: grupo }));
    }
    if (filasFoto.length) hijos.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, borders: sinBordes, rows: filasFoto }));
  }

  // ── 6. Recomendaciones y conformidad ──────────────────────────
  hijos.push(barra(`${i.fotos.length ? 6 : 5}. RECOMENDACIONES Y CONFORMIDAD`));
  hijos.push(...lista(i.recomendaciones));

  // Firmas (dos columnas: técnico / cliente)
  const lineaFirma = (arriba: Paragraph[], nombre: string, rol: string) =>
    new TableCell({
      width: { size: 50, type: WidthType.PERCENTAGE },
      borders: sinBordes,
      margins: { top: 300, bottom: 0, left: 120, right: 120 },
      children: [
        ...arriba,
        new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' } }, children: [new TextRun({ text: '', size: 2 })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60 }, children: [new TextRun({ text: nombre, bold: true, size: 16 })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: rol, color: GRIS, size: 14 })] }),
      ],
    });
  const firmaImg = i.firmaCliente ? aBytes(i.firmaCliente) : null;
  hijos.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: sinBordes,
      rows: [
        new TableRow({
          children: [
            lineaFirma([], d.tecnicos[0]?.nombre ?? 'Técnico responsable', 'Técnico responsable · COLD WORK'),
            lineaFirma(
              firmaImg ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'png', data: firmaImg, transformation: { width: 150, height: 50 } })] })] : [],
              i.firmaNombre || 'Cliente',
              `Conformidad del cliente${i.firmaDni ? ` · DNI ${i.firmaDni}` : ''}`,
            ),
          ],
        }),
      ],
    }),
  );

  // ── Portada (página 1, imagen a sangre) ───────────────────────
  const portadaUrl = await portadaPng(d, logo?.data ?? null, fotosEnOrden(i.fotos).map((f) => f.url), 1240, 1754);
  // ── Anexos (reportes Testo): cada página como imagen a lo ancho ──
  for (const anexo of d.anexos ?? []) {
    hijos.push(barra(`ANEXO · ${anexo.nombre}`.toUpperCase().slice(0, 90)));
    for (const pagina of anexo.paginas) {
      const dim = await medidasImg(pagina);
      const escala = Math.min(1, 620 / dim.w);
      hijos.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 80, after: 80 },
          children: [new ImageRun({ type: 'jpg', data: aBytes(pagina), transformation: { width: Math.round(dim.w * escala), height: Math.round(dim.h * escala) } })],
        }),
      );
    }
  }

  const portada = new Paragraph({
    spacing: { before: 0, after: 0 },
    children: [new ImageRun({ type: 'png', data: aBytes(portadaUrl), transformation: { width: 794, height: 1122 } })],
  });

  const doc = new Document({
    creator: d.empresa.razonSocial,
    title: `Informe técnico ${o.informeNumero ?? o.numero}`,
    styles: { default: { document: { run: { font: 'Arial', size: 18, color: '1A1A1A' } } } },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
        children: [portada],
      },
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 800, bottom: 800, left: 800, right: 800 } } },
        children: hijos,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `informe-tecnico-${o.informeNumero ?? o.numero}.docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
