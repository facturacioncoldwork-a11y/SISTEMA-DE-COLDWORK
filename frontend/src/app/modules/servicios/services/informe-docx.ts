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

  const doc = new Document({
    creator: d.empresa.razonSocial,
    title: `Informe técnico ${o.informeNumero ?? o.numero}`,
    styles: { default: { document: { run: { font: 'Arial', size: 18, color: '1A1A1A' } } } },
    sections: [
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
