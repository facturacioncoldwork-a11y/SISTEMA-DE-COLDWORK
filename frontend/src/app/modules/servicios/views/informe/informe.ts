import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { map } from 'rxjs';
import { mensajeError } from '../../../../core/api/errores';
import { EmpresaActualService } from '../../../../core/empresa/services/empresa-actual.service';
import { RedService } from '../../../../core/red/red.service';
import { Firma } from '../../components/firma/firma';
import { VistaPreviaInforme, type DatosPreviaInforme } from '../../components/vista-previa-informe/vista-previa-informe';
import { AREAS_SUGERIDAS, ATS, CUADROS_PRESET, ESTADOS_ORDEN, MEDICIONES, PRIORIDADES, TIPOS_SERVICIO } from '../../data/catalogos';
import type { Anexo, AreaTrabajo, CuadroTecnico, Foto, Informe, SeccionInforme } from '../../models/servicios.model';
import { FotosService } from '../../services/fotos.service';
import { construirDatosInforme } from '../../services/informe-datos';
import type { DatosInformePdf } from '../../services/informe-pdf';
import { IaApi, type Preferencia } from '../../services/ia-api.service';
import { aJpegBase64 } from '../../utils/imagen';
import { calcularParametros, evaluarRango } from '../../utils/parametros';
import { ExpedientesStore } from '../../services/expedientes-store.service';
import { ServiciosStore } from '../../services/servicios-store.service';

/**
 * Informe técnico de campo. El técnico lo llena en el celular durante el servicio:
 * ATS → diagnóstico y mediciones → trabajos y repuestos → fotos → firma del cliente.
 * Se imprime o guarda en PDF con el formato de la empresa.
 */
@Component({
  selector: 'app-informe-tecnico',
  imports: [FormsModule, RouterLink, Firma, VistaPreviaInforme],
  templateUrl: './informe.html',
  styleUrl: './informe.scss',
})
export class InformeTecnico {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly avisos = inject(MessageService);
  protected readonly sim = inject(ServiciosStore);
  protected readonly empresa = inject(EmpresaActualService);
  private readonly fotos = inject(FotosService);
  private readonly ia = inject(IaApi);
  private readonly expedientes = inject(ExpedientesStore);
  private readonly red = inject(RedService);
  /** ¿Hay conexión? (la IA y el cierre con firma la necesitan). */
  protected readonly enLinea = this.red.enLinea;

  constructor() {
    // Mensajes del equipo de esta orden (al abrirla)
    effect(() => {
      const id = this.id();
      if (id) untracked(() => void this.sim.cargarMensajes(id));
    });
  }

  protected readonly ats = ATS;
  protected readonly mediciones = MEDICIONES;
  protected readonly estados = ESTADOS_ORDEN;
  protected readonly prioridades = PRIORIDADES;
  protected readonly tipos = TIPOS_SERVICIO;

  private readonly id = toSignal(this.ruta.paramMap.pipe(map((p) => p.get('id') ?? '')), { initialValue: '' });
  protected readonly orden = computed(() => this.sim.orden(this.id()));
  protected readonly cliente = computed(() => this.sim.cliente(this.orden()?.clienteId ?? ''));
  protected readonly equipo = computed(() => this.sim.equipo(this.orden()?.equipoId ?? ''));
  protected readonly inf = computed(() => this.orden()?.informe);
  protected readonly cerrada = computed(() => this.orden()?.estado === 'cerrada');
  /** La orden tiene cambios aún no subidos al servidor (se verá al reconectar). */
  protected readonly pendiente = computed(() => this.sim.pendientes().has(this.id()));

  protected readonly atsCompleto = computed(() => ATS.every((a) => this.inf()?.ats[a.clave]));

  // ── Tiempo real: quién está en la orden y qué edita; mensajes del equipo ──
  protected readonly presentes = computed(() => this.sim.presencia()[this.id()] ?? []);
  protected texto = '';

  protected editando(seccion: SeccionInforme): string | null {
    const p = this.presentes().filter((x) => x.seccion === seccion);
    return p.length ? p.map((x) => this.sim.tecnico(x.tecnicoId)?.nombre.split(' ')[0]).join(' y ') : null;
  }

  protected enviar() {
    const o = this.orden();
    const t = this.texto.trim();
    if (!o || !t) return;
    void this.sim.enviarMensaje(o.id, t.slice(0, 500));
    this.texto = '';
  }
  protected readonly nuevoRepuesto = signal({ descripcion: '', cantidad: 1, unidad: 'UND' });

  /** Avance del informe (para la barra): qué secciones ya tienen datos. */
  protected readonly avance = computed(() => {
    const i = this.inf();
    if (!i) return 0;
    const partes = [
      this.atsCompleto(),
      i.mediciones.some((m) => m.valor !== null),
      !!i.diagnostico.trim(),
      !!i.trabajos.trim(),
      i.fotos.length > 0,
      i.equipoOperativo !== null,
      !!i.firmaCliente || !!i.firmaNombre,
    ];
    return Math.round((partes.filter(Boolean).length / partes.length) * 100);
  });

  protected unidad(clave: string) {
    return MEDICIONES.find((m) => m.clave === clave)?.unidad ?? '';
  }
  protected nombreMedicion(clave: string) {
    return MEDICIONES.find((m) => m.clave === clave)?.nombre ?? clave;
  }

  protected cambiar(cambios: Partial<Informe>) {
    const o = this.orden();
    if (o && !this.cerrada()) this.sim.actualizarInforme(o.id, cambios);
  }

  protected marcarAts(clave: string, valor: boolean) {
    this.cambiar({ ats: { ...this.inf()!.ats, [clave]: valor } });
  }

  protected medir(clave: string, valor: number | null) {
    this.cambiar({ mediciones: this.inf()!.mediciones.map((m) => (m.clave === clave ? { ...m, valor } : m)) });
  }

  protected agregarRepuesto() {
    const r = this.nuevoRepuesto();
    if (!r.descripcion.trim() || r.cantidad <= 0) return;
    this.cambiar({ repuestos: [...this.inf()!.repuestos, { ...r, descripcion: r.descripcion.trim() }] });
    this.nuevoRepuesto.set({ descripcion: '', cantidad: 1, unidad: 'UND' });
  }

  protected quitarRepuesto(i: number) {
    this.cambiar({ repuestos: this.inf()!.repuestos.filter((_, j) => j !== i) });
  }

  // ── Descripción por áreas (Cámara, Sala de máquinas, Túnel…) ──
  protected readonly areasSugeridas = AREAS_SUGERIDAS;
  protected readonly areas = computed<AreaTrabajo[]>(() => this.inf()?.areas ?? []);

  protected agregarArea(nombre = '') {
    this.cambiar({ areas: [...this.areas(), { id: crypto.randomUUID(), nombre, detalle: '' }] });
  }
  protected cambiarArea(id: string, cambios: Partial<AreaTrabajo>) {
    this.cambiar({ areas: this.areas().map((a) => (a.id === id ? { ...a, ...cambios } : a)) });
  }
  protected quitarArea(id: string) {
    this.cambiar({ areas: this.areas().filter((a) => a.id !== id) });
  }

  /** Pasa a limpio las notas del área con IA (una acción por línea). */
  protected readonly ordenandoArea = signal<string | null>(null);
  protected async ordenarArea(a: AreaTrabajo) {
    if (this.cerrada() || !a.detalle.trim()) return;
    this.ordenandoArea.set(a.id);
    try {
      const r = await this.ia.ordenarTexto(a.detalle);
      if (r.texto.trim()) this.cambiarArea(a.id, { detalle: r.texto });
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo ordenar con IA', detail: mensajeError(e) ?? 'Inténtalo de nuevo.', life: 5000 });
    } finally {
      this.ordenandoArea.set(null);
    }
  }

  /** Mejora la redacción y corrige la ortografía del área con IA (sin cambiar los datos técnicos). */
  protected readonly mejorandoArea = signal<string | null>(null);
  protected async mejorarArea(a: AreaTrabajo) {
    if (this.cerrada() || !a.detalle.trim()) return;
    this.mejorandoArea.set(a.id);
    try {
      const r = await this.ia.redactar(a.detalle);
      if (r.texto.trim()) this.cambiarArea(a.id, { detalle: r.texto });
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo mejorar con IA', detail: mensajeError(e) ?? 'Inténtalo de nuevo.', life: 5000 });
    } finally {
      this.mejorandoArea.set(null);
    }
  }

  /** Sube foto(s) del avance (hasta 3) y la IA arma áreas y cuadros, para revisar y corregir. */
  protected readonly rellenandoFoto = signal(false);
  protected async rellenarConFoto(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const archivos = Array.from(input.files ?? []).filter((f) => f.type.startsWith('image/')).slice(0, 3);
    input.value = '';
    if (this.cerrada() || !this.orden() || !archivos.length) return;
    this.rellenandoFoto.set(true);
    try {
      const imagenes = await Promise.all(archivos.map((f) => aJpegBase64(f)));
      const r = await this.ia.leerAvance(imagenes, '', 'image/jpeg');
      const nuevasAreas = r.areas.map((a) => ({ id: crypto.randomUUID(), nombre: a.nombre.slice(0, 80), detalle: a.detalle.slice(0, 4000) }));
      const nuevosCuadros = r.cuadros.map((c) => ({ id: crypto.randomUUID(), titulo: c.titulo.slice(0, 80), columnas: c.columnas, filas: c.filas }));
      this.cambiar({ areas: [...this.areas(), ...nuevasAreas], cuadros: [...this.cuadros(), ...nuevosCuadros] });
      this.avisos.add({ severity: 'success', summary: 'La IA rellenó el informe', detail: 'Revisa y corrige lo que haga falta antes de firmar.', life: 6000 });
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo leer la foto', detail: mensajeError(e) ?? 'Prueba con otra foto más clara o conéctala en Configuración → Conexión con IA.', life: 6000 });
    } finally {
      this.rellenandoFoto.set(false);
    }
  }

  // ── Asistente IA conversacional del informe ──
  protected mostrarAsistente = signal(false);
  protected instruccion = '';
  protected readonly enviandoAsistente = signal(false);
  protected readonly conversacion = signal<{ rol: 'tu' | 'ia'; texto: string }[]>([]);
  protected readonly preferencias = signal<Preferencia[]>([]);
  private prefsCargadas = false;

  protected abrirAsistente() {
    const abrir = !this.mostrarAsistente();
    this.mostrarAsistente.set(abrir);
    if (abrir && !this.prefsCargadas) void this.cargarPreferencias();
  }

  private async cargarPreferencias() {
    try {
      this.preferencias.set((await this.ia.preferencias()) ?? []);
      this.prefsCargadas = true;
    } catch {
      // La lista de preferencias es secundaria: si falla, no estorba al asistente.
    }
  }

  /** Envía la instrucción al asistente, aplica los cambios al informe y guarda lo aprendido. */
  protected async preguntarAsistente() {
    const o = this.orden();
    const instruccion = this.instruccion.trim();
    const i = this.inf();
    if (!o || this.cerrada() || !instruccion || !i || this.enviandoAsistente()) return;
    const eq = this.equipo();
    const informe = {
      diagnostico: i.diagnostico,
      trabajos: i.trabajos,
      recomendaciones: i.recomendaciones,
      areas: (i.areas ?? []).map((a) => ({ nombre: a.nombre, detalle: a.detalle })),
      cuadros: (i.cuadros ?? []).map((c) => ({ titulo: c.titulo, columnas: c.columnas, filas: c.filas })),
      contexto: { equipo: [eq?.tipo, eq?.marca, eq?.modelo].filter(Boolean).join(' '), tipo: this.tipos[o.tipo].nombre },
    };
    this.conversacion.update((c) => [...c, { rol: 'tu' as const, texto: instruccion }]);
    this.instruccion = '';
    this.enviandoAsistente.set(true);
    try {
      const r = await this.ia.asistenteInforme(informe, instruccion);
      const cambios: Partial<Informe> = {};
      if (r.cambios.diagnostico !== undefined) cambios.diagnostico = r.cambios.diagnostico;
      if (r.cambios.trabajos !== undefined) cambios.trabajos = r.cambios.trabajos;
      if (r.cambios.recomendaciones !== undefined) cambios.recomendaciones = r.cambios.recomendaciones;
      if (r.cambios.areas !== undefined) cambios.areas = r.cambios.areas.map((a) => ({ id: crypto.randomUUID(), nombre: a.nombre.slice(0, 80), detalle: a.detalle.slice(0, 4000) }));
      if (r.cambios.cuadros !== undefined) cambios.cuadros = r.cambios.cuadros.map((c) => ({ id: crypto.randomUUID(), titulo: c.titulo.slice(0, 80), columnas: c.columnas, filas: c.filas }));
      this.cambiar(cambios);
      this.conversacion.update((c) => [...c, { rol: 'ia' as const, texto: r.mensaje }]);
      if (r.aprendido) {
        this.avisos.add({ severity: 'success', summary: 'Aprendí una preferencia', detail: r.aprendido, life: 5000 });
        void this.cargarPreferencias();
      }
    } catch (e) {
      this.conversacion.update((c) => [...c, { rol: 'ia' as const, texto: 'No pude aplicar el cambio.' }]);
      this.avisos.add({ severity: 'error', summary: 'No se pudo usar el asistente', detail: mensajeError(e) ?? 'Inténtalo de nuevo o conéctala en Configuración → Conexión con IA.', life: 6000 });
    } finally {
      this.enviandoAsistente.set(false);
    }
  }

  protected async borrarPreferencia(id: string) {
    try {
      await this.ia.quitarPreferencia(id);
      this.preferencias.update((l) => l.filter((p) => p.id !== id));
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo olvidar la preferencia', detail: mensajeError(e) ?? 'Inténtalo de nuevo.', life: 5000 });
    }
  }

  // ── Anexos: reportes de instrumentos (Testo) ──
  protected readonly anexos = computed<Anexo[]>(() => this.inf()?.anexos ?? []);
  protected readonly subiendoAnexo = signal(false);

  private archivoABase64(f: File): Promise<string> {
    return new Promise((ok, mal) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(',')[1] ?? '');
      r.onerror = () => mal(new Error('No se pudo leer el archivo'));
      r.readAsDataURL(f);
    });
  }

  /** Sube un reporte Testo (PDF o foto): lo adjunta al informe y deja que la IA extraiga sus valores. */
  protected async subirAnexo(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    const o = this.orden();
    if (!archivo || !o || this.cerrada()) return;
    const esPdf = archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
    const esImg = archivo.type.startsWith('image/');
    if (!esPdf && !esImg) {
      this.avisos.add({ severity: 'warn', summary: 'Formato no válido', detail: 'Sube el reporte en PDF o una foto.', life: 4000 });
      return;
    }
    this.subiendoAnexo.set(true);
    try {
      const { ruta, tipo } = await this.fotos.subirAnexo(o.id, archivo);
      this.cambiar({ anexos: [...this.anexos(), { id: crypto.randomUUID(), nombre: archivo.name.slice(0, 120), tipo, ruta }] });
      try {
        const base64 = esPdf ? await this.archivoABase64(archivo) : await aJpegBase64(archivo);
        const r = await this.ia.leerTesto(base64, esPdf ? 'application/pdf' : 'image/jpeg');
        const cambios: Partial<Informe> = {};
        if (r.cuadros?.length) {
          cambios.cuadros = [...this.cuadros(), ...r.cuadros.map((c) => ({ id: crypto.randomUUID(), titulo: (c.titulo || 'Reporte Testo').slice(0, 80), columnas: c.columnas, filas: c.filas }))];
        }
        if (r.mediciones?.length) {
          cambios.mediciones = this.inf()!.mediciones.map((m) => {
            const f = r.mediciones.find((x) => x.clave === m.clave);
            return f ? { ...m, valor: f.valor } : m;
          });
        }
        if (Object.keys(cambios).length) this.cambiar(cambios);
        this.avisos.add({ severity: 'success', summary: 'La IA leyó el reporte', detail: 'Revisa los valores que agregó antes de firmar.', life: 6000 });
      } catch {
        this.avisos.add({ severity: 'info', summary: 'Reporte adjuntado', detail: 'Quedó adjunto al informe; no se pudieron extraer datos automáticamente.', life: 6000 });
      }
    } catch (e) {
      this.avisos.add({ severity: 'error', summary: 'No se pudo adjuntar el reporte', detail: mensajeError(e) ?? 'Inténtalo de nuevo.', life: 5000 });
    } finally {
      this.subiendoAnexo.set(false);
    }
  }

  protected quitarAnexo(id: string) {
    this.cambiar({ anexos: this.anexos().filter((a) => a.id !== id) });
  }

  // ── Cuadros técnicos (megado/aislamiento, resistencias, amperaje, voltaje) ──
  protected readonly cuadrosPreset = CUADROS_PRESET;
  protected readonly cuadros = computed<CuadroTecnico[]>(() => this.inf()?.cuadros ?? []);

  protected agregarCuadro(preset: (typeof CUADROS_PRESET)[number]) {
    const nuevo: CuadroTecnico = {
      id: crypto.randomUUID(),
      titulo: preset.titulo,
      columnas: [...preset.columnas],
      filas: preset.filas ? preset.filas.map((f) => [...f]) : [preset.columnas.map(() => '')],
    };
    this.cambiar({ cuadros: [...this.cuadros(), nuevo] });
  }
  private mapCuadro(id: string, fn: (c: CuadroTecnico) => CuadroTecnico) {
    this.cambiar({ cuadros: this.cuadros().map((c) => (c.id === id ? fn(c) : c)) });
  }
  protected cambiarTituloCuadro(id: string, titulo: string) {
    this.mapCuadro(id, (c) => ({ ...c, titulo: titulo.slice(0, 80) }));
  }
  protected cambiarCelda(id: string, fila: number, col: number, valor: string) {
    this.mapCuadro(id, (c) => ({
      ...c,
      filas: c.filas.map((f, i) => (i === fila ? f.map((v, j) => (j === col ? valor.slice(0, 60) : v)) : f)),
    }));
  }
  protected agregarFila(id: string) {
    this.mapCuadro(id, (c) => ({ ...c, filas: [...c.filas, c.columnas.map(() => '')] }));
  }
  protected quitarFila(id: string, fila: number) {
    this.mapCuadro(id, (c) => ({ ...c, filas: c.filas.filter((_, i) => i !== fila) }));
  }
  protected quitarCuadro(id: string) {
    this.cambiar({ cuadros: this.cuadros().filter((c) => c.id !== id) });
  }

  /** Índices de las columnas ideal/medido/observación de un cuadro, si las tiene (para auto-evaluar rangos). */
  private columnasRango(c: CuadroTecnico): { ideal: number; medido: number; obs: number } | null {
    const buscar = (claves: string[]) => c.columnas.findIndex((col) => claves.some((k) => col.toLowerCase().includes(k)));
    const ideal = buscar(['ideal', 'fábrica', 'fabrica']);
    const medido = buscar(['equipo', 'medid', 'prueba']);
    const obs = buscar(['observ']);
    return ideal >= 0 && medido >= 0 && obs >= 0 ? { ideal, medido, obs } : null;
  }
  /** ¿Este cuadro admite el botón de auto-evaluar DENTRO/FUERA DE RANGO? */
  protected esCuadroEvaluable(c: CuadroTecnico): boolean {
    return this.columnasRango(c) !== null;
  }
  /** Rellena la columna Observación comparando el valor medido con el rango ideal. Lo que no se pueda, se deja igual. */
  protected evaluarRangos(id: string) {
    this.mapCuadro(id, (c) => {
      const idx = this.columnasRango(c);
      if (!idx) return c;
      return {
        ...c,
        filas: c.filas.map((f) => {
          const r = evaluarRango(f[idx.ideal] ?? '', f[idx.medido] ?? '');
          return r ? f.map((v, j) => (j === idx.obs ? r : v)) : f;
        }),
      };
    });
  }

  protected readonly subiendo = signal(0);

  /** Fotos desde la cámara del celular o la galería: se comprimen y van al almacenamiento privado. */
  protected async subirFotos(ev: Event, etapa: Foto['etapa']) {
    const o = this.orden();
    const input = ev.target as HTMLInputElement;
    const archivos = Array.from(input.files ?? []).filter((f) => f.type.startsWith('image/')).slice(0, 6);
    input.value = '';
    if (!o || !archivos.length) return;
    this.subiendo.update((n) => n + archivos.length);
    for (const f of archivos) {
      try {
        const url = await this.fotos.subir(o.id, f);
        this.cambiar({ fotos: [...this.inf()!.fotos, { id: crypto.randomUUID(), etapa, url, nota: '' }] });
      } catch {
        this.avisos.add({ severity: 'error', summary: 'No se pudo subir una foto', detail: 'Revisa tu conexión e inténtalo de nuevo.', life: 4500 });
      } finally {
        this.subiendo.update((n) => n - 1);
      }
    }
  }

  protected fotoUrl(ruta: string) {
    return this.fotos.url(ruta);
  }

  protected notaFoto(id: string, nota: string) {
    this.cambiar({ fotos: this.inf()!.fotos.map((f) => (f.id === id ? { ...f, nota: nota.slice(0, 120) } : f)) });
  }

  protected quitarFoto(id: string) {
    this.cambiar({ fotos: this.inf()!.fotos.filter((f) => f.id !== id) });
  }

  protected fotosDe(etapa: Foto['etapa']) {
    return this.inf()?.fotos.filter((f) => f.etapa === etapa) ?? [];
  }

  protected empezar() {
    const o = this.orden();
    if (!o) return;
    if (!this.atsCompleto()) {
      this.avisos.add({ severity: 'warn', summary: 'Primero el ATS', detail: 'Marca todo el Análisis de Trabajo Seguro antes de empezar.', life: 4500 });
      return;
    }
    this.sim.actualizar(o.id, { estado: 'en_curso' });
    this.cambiar({ inicio: ahoraLocal() });
  }

  protected terminar() {
    const o = this.orden();
    const i = this.inf();
    if (!o || !i) return;
    if (!i.trabajos.trim() || i.equipoOperativo === null) {
      this.avisos.add({ severity: 'warn', summary: 'Falta completar', detail: 'Describe el trabajo realizado e indica si el equipo queda operativo.', life: 4500 });
      return;
    }
    this.sim.actualizar(o.id, { estado: 'por_firmar' });
    this.cambiar({ fin: ahoraLocal() });
  }

  protected cerrar() {
    const o = this.orden();
    const i = this.inf();
    if (!o || !i) return;
    if (!i.firmaCliente || !i.firmaNombre?.trim()) {
      this.avisos.add({ severity: 'warn', summary: 'Falta la conformidad', detail: 'El cliente debe firmar y escribir su nombre.', life: 4500 });
      return;
    }
    void this.sim.cerrar(o.id).then((ok) => {
      if (ok) this.avisos.add({ severity: 'success', summary: `${o.numero} cerrada`, detail: 'El informe quedó firmado y ya no se puede cambiar. Descarga el PDF para el cliente.', life: 5000 });
    });
  }

  protected imprimir() {
    window.print();
  }

  protected readonly generando = signal(false);
  protected readonly generandoWord = signal(false);

  /** Parámetros de operación que se calculan solos con las mediciones (relación de compresión, etc.). */
  protected readonly parametros = computed(() => {
    const o = this.orden();
    return o ? calcularParametros(o.informe.mediciones) : [];
  });

  // ── Vista previa en vivo del informe (formato documento) ──
  /** Abierta por defecto en pantallas anchas; en el celular se abre a pedido. */
  protected readonly vistaPrevia = signal(typeof window !== 'undefined' && window.innerWidth >= 1100);
  protected alternarPrevia() {
    this.vistaPrevia.update((v) => !v);
  }

  /** Datos del informe en formato documento, para la vista previa; se recalcula al editar. */
  protected readonly previa = computed<DatosPreviaInforme | null>(() => {
    const o = this.orden();
    const i = this.inf();
    if (!o || !i) return null;
    const eq = this.equipo();
    const cli = this.cliente();
    const e = this.empresa.actual();
    const fechaPe = (f: string) => (f && f.length >= 10 ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}` : f);
    const doc = cli?.ruc ? 'RUC ' + cli.ruc : '';
    return {
      empresaNombre: e?.razonSocial ?? 'COLD WORK S.A.C.',
      ruc: e?.ruc ?? null,
      numero: o.numero,
      informeNumero: o.informeNumero ?? null,
      fecha: fechaPe(i.fin ? i.fin.slice(0, 10) : o.fecha),
      tipoServicio: this.tipos[o.tipo].nombre,
      cliente: cli ? { nombre: cli.razonSocial, doc, direccion: cli.direccion ?? '' } : null,
      equipo: eq
        ? { tipo: eq.tipo, codigo: eq.codigo, marca: eq.marca, modelo: eq.modelo, serie: eq.serie, refrigerante: eq.refrigerante, capacidad: eq.capacidad, ubicacion: eq.ubicacion }
        : null,
      tecnicos: o.tecnicos.map((t) => this.sim.tecnico(t)?.nombre ?? '').filter(Boolean),
      reporteCliente: o.descripcion ?? '',
      ats: ATS.map((a) => ({ texto: a.texto, cumple: !!i.ats[a.clave] })),
      mediciones: i.mediciones.map((m) => ({ nombre: this.nombreMedicion(m.clave), valor: m.valor, unidad: this.unidad(m.clave) })),
      parametros: this.parametros(),
      diagnostico: i.diagnostico ?? '',
      areas: (i.areas ?? []).map((a) => ({ nombre: a.nombre, detalle: a.detalle })),
      trabajos: i.trabajos ?? '',
      repuestos: i.repuestos ?? [],
      gasCargadoKg: i.gasCargadoKg ?? null,
      gasRecuperadoKg: i.gasRecuperadoKg ?? null,
      cuadros: (i.cuadros ?? []).map((c) => ({ titulo: c.titulo, columnas: c.columnas, filas: c.filas })),
      fotos: (i.fotos ?? []).map((f) => ({ etapa: f.etapa, url: this.fotos.url(f.url), nota: f.nota ?? '' })),
      equipoOperativo: i.equipoOperativo,
      recomendaciones: i.recomendaciones ?? '',
      firmaCliente: i.firmaCliente ?? null,
      firmaNombre: i.firmaNombre ?? '',
      firmaDni: i.firmaDni ?? '',
      tecnicoResponsable: this.sim.tecnico(o.tecnicos[0])?.nombre ?? '',
      anexos: (i.anexos ?? []).map((a) => ({ nombre: a.nombre, tipo: a.tipo })),
    };
  });

  /** Datos del informe comunes al PDF y al Word (con las fotos ya con enlace firmado). */
  private async datosInforme(): Promise<DatosInformePdf | null> {
    const o = this.orden();
    if (!o) return null;
    return construirDatosInforme(o, { sim: this.sim, empresa: this.empresa, fotos: this.fotos, expedientes: this.expedientes });
  }

  /** PDF formal con fotos y firma, listo para enviar al cliente. */
  protected async descargarPdf() {
    this.generando.set(true);
    try {
      const d = await this.datosInforme();
      if (!d) return;
      const { descargarInformePdf } = await import('../../services/informe-pdf');
      await descargarInformePdf(d);
    } catch {
      this.avisos.add({ severity: 'error', summary: 'No se pudo generar el PDF', life: 4000 });
    } finally {
      this.generando.set(false);
    }
  }

  /** Word (.docx) editable, con el mismo contenido y formato que el PDF. */
  protected async descargarWord() {
    this.generandoWord.set(true);
    try {
      const d = await this.datosInforme();
      if (!d) return;
      const { descargarInformeDocx } = await import('../../services/informe-docx');
      await descargarInformeDocx(d);
    } catch {
      this.avisos.add({ severity: 'error', summary: 'No se pudo generar el Word', life: 4000 });
    } finally {
      this.generandoWord.set(false);
    }
  }

  protected volver() {
    void this.router.navigateByUrl('/servicios');
  }

  protected horas(i: Informe): string {
    if (!i.inicio || !i.fin) return '—';
    const min = Math.max(0, (Date.parse(i.fin) - Date.parse(i.inicio)) / 60000);
    return `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')} min`;
  }

  protected iniciales(id: string) {
    return (this.sim.tecnico(id)?.nombre ?? '?').split(' ').map((p) => p[0]).slice(0, 2).join('');
  }
}

/**
 * Fecha y hora LOCAL "AAAA-MM-DDTHH:MM". No usar toISOString(): es UTC y el informe mostraría
 * la hora de Lima con 5 horas de más (el técnico empieza 09:00 y el PDF dice 14:00).
 */
export function ahoraLocal(d = new Date()): string {
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}
