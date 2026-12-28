import { Component, computed, DestroyRef, inject, signal } from '@angular/core';

interface Escena {
  id: 'factura' | 'kardex' | 'caja' | 'ventas' | 'asistencia' | 'asiento';
  icono: string;
  modulo: string;
  frase: string;
  /** Dos avisos flotantes alrededor de la ventana. */
  avisos: [Aviso, Aviso];
}

interface Aviso {
  icono: string;
  texto: string;
}

/**
 * Vitrina del lado derecho de las pantallas de entrada (iniciar sesión y crear cuenta).
 * Muestra, una a una, maquetas de lo que hace cada módulo. Todo es dibujo ilustrativo:
 * no lee datos de ninguna empresa.
 * Estilo: skill motionsites-web-builder (marco inset, negro frío, una sola luz, sin manchas que floten).
 */
@Component({
  selector: 'app-presentacion',
  template: `
    <section
      class="vitrina"
      [style.--rx]="rx() + 'deg'"
      [style.--ry]="ry() + 'deg'"
      (mouseenter)="pausado.set(true)"
      (mouseleave)="salir()"
      (mousemove)="mover($event)"
      aria-label="Lo que puedes hacer en el sistema"
    >
      <div class="luz" aria-hidden="true"></div>
      <div class="puntillos" aria-hidden="true"></div>

      <div class="rotulos" aria-hidden="true">
        <span><i></i>Lima · {{ hora() }}</span>
        <span>{{ dosCifras(indice() + 1) }} / {{ dosCifras(escenas.length) }}</span>
      </div>

      @for (e of [actual()]; track e.id) {
        <div class="escena">
          <div class="cabeza">
            <span class="ico"><i [class]="e.icono"></i></span>
            <div>
              <strong>{{ e.modulo }}</strong>
              <span>{{ e.frase }}</span>
            </div>
          </div>

          <div class="marco" aria-hidden="true">
          @for (a of e.avisos; track a.texto) {
            <div [class]="'aviso p' + $index">
              <i [class]="a.icono"></i><span>{{ a.texto }}</span>
            </div>
          }
          <div class="ventana">
            <div class="barra"><i></i><i></i><i></i></div>
            @switch (e.id) {
              @case ('factura') {
                <div class="doc">
                  <div class="fila"><b>Factura electrónica</b><em>F001-000248</em></div>
                  <div class="linea larga"></div>
                  <div class="linea"></div>
                  <div class="tabla">
                    <span>Mantenimiento preventivo</span><span>S/ 3,800.00</span>
                    <span>Repuestos</span><span>S/ 1,250.00</span>
                    <span>IGV 18 %</span><span>S/ 909.00</span>
                  </div>
                  <div class="fila total"><b>Total</b><b>S/ 5,959.00</b></div>
                  <span class="chip ok"><i class="pi pi-check-circle"></i> Aceptada por SUNAT</span>
                </div>
              }
              @case ('kardex') {
                <div class="barras">
                  @for (b of barras; track $index) {
                    <span [style.height.%]="b" [style.animation-delay.ms]="$index * 70"></span>
                  }
                </div>
                <div class="fila">
                  <span>Stock por almacén</span>
                  <span class="chip alerta"><i class="pi pi-exclamation-triangle"></i> 3 por reponer</span>
                </div>
              }
              @case ('caja') {
                <div class="saldos">
                  <div><small>Ingresos</small><b class="sube">+ S/ 48,250</b></div>
                  <div><small>Egresos</small><b class="baja">− S/ 31,900</b></div>
                </div>
                <svg class="curva" viewBox="0 0 300 90" preserveAspectRatio="none">
                  <path d="M0,70 C40,60 60,30 100,38 S160,70 200,40 S260,12 300,18" />
                </svg>
                <span class="chip"><i class="pi pi-sync"></i> Tipo de cambio SBS del día, automático</span>
              }
              @case ('ventas') {
                <div class="embudo">
                  @for (p of etapas; track p.n) {
                    <div>
                      <span>{{ p.n }}</span><i [style.width.%]="p.w" [style.animation-delay.ms]="$index * 90"></i><b>{{ p.c }}</b>
                    </div>
                  }
                </div>
                <span class="chip ok"><i class="pi pi-send"></i> Cotización enviada al cliente</span>
              }
              @case ('asistencia') {
                <ul class="lista">
                  @for (m of marcas; track m.n) {
                    <li [style.animation-delay.ms]="$index * 110">
                      <span class="av">{{ m.n[0] }}</span><span>{{ m.n }}</span><b>{{ m.h }}</b><em [class]="m.e">{{ m.t }}</em>
                    </li>
                  }
                </ul>
              }
              @case ('asiento') {
                <div class="asiento">
                  <span class="t">Cuenta</span><span class="t">Debe</span><span class="t">Haber</span>
                  <span>1212 Facturas por cobrar</span><span>5,959.00</span><span></span>
                  <span>4011 IGV</span><span></span><span>909.00</span>
                  <span>7041 Servicios</span><span></span><span>5,050.00</span>
                </div>
                <span class="chip ok"><i class="pi pi-verified"></i> Cuadrado: el asiento se hizo solo</span>
              }
            }
          </div>
          </div>
        </div>
      }

      <div class="puntos">
        @for (e of escenas; track e.id; let i = $index) {
          <button type="button" [class.activo]="i === indice()" [attr.aria-label]="'Ver ' + e.modulo" (click)="ir(i)">
            <span class="pastilla">
              @if (i === indice()) {
                <i [class.quieto]="pausado()"></i>
              }
            </span>
          </button>
        }
      </div>

      <!-- Tres datos verificables del sistema -->
      <ul class="datos">
        <li><i class="pi pi-bolt" aria-hidden="true"></i>Asientos automáticos</li>
        <li><i class="pi pi-sync" aria-hidden="true"></i>Tipo de cambio SBS diario</li>
        <li><i class="pi pi-shield" aria-hidden="true"></i>Acceso por cargo y área</li>
      </ul>
    </section>
  `,
  styles: `
    :host { display: block; padding: 1rem 1rem 1rem 0; --entrar: cubic-bezier(0.16, 1, 0.3, 1); }
    .vitrina {
      position: relative; overflow: hidden; height: 100%; min-height: 34rem; border-radius: 1.75rem;
      background: #0a0d12; border: 1px solid rgb(255 255 255 / 0.08);
      box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.05);
      display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 4.5rem 2.5rem 6.5rem;
      animation: asentar 1.4s 0.15s var(--entrar) both;
    }
    @keyframes asentar { from { opacity: 0; transform: scale(1.025); } }

    /* Una sola luz fría desde arriba: da profundidad sin manchas que floten */
    .luz {
      position: absolute; inset: 0; pointer-events: none;
      background:
        radial-gradient(90% 55% at 50% -8%, rgb(125 211 252 / 0.2), transparent 62%),
        linear-gradient(180deg, transparent 55%, rgb(5 7 10 / 0.7));
    }
    .puntillos {
      position: absolute; inset: 0; pointer-events: none;
      background-image: radial-gradient(rgb(255 255 255 / 0.11) 1px, transparent 1px); background-size: 22px 22px;
      mask-image: radial-gradient(ellipse 70% 60% at 50% 45%, #000 20%, transparent 75%);
    }

    /* Rótulos de esquina: hora de Lima e índice de la escena */
    .rotulos {
      position: absolute; top: 1.5rem; left: 1.75rem; right: 1.75rem; display: flex; justify-content: space-between;
      font-size: 0.68rem; font-weight: 500; letter-spacing: 0.18em; text-transform: uppercase;
      color: rgb(244 246 248 / 0.5); font-variant-numeric: tabular-nums;
    }
    .rotulos span { display: inline-flex; align-items: center; gap: 0.55rem; }
    .rotulos i { width: 6px; height: 6px; border-radius: 50%; background: #7dd3fc; }

    /* Deja 1.25rem por lado para que los avisos, que sobresalen de la ventana, no los corte el panel en pantallas de ~1000–1250 px */
    .escena { position: relative; width: min(35rem, 100% - 2.5rem); display: flex; flex-direction: column; gap: 2.6rem; }
    @keyframes entrar { from { opacity: 0; transform: translateY(18px) scale(0.98); } }
    @keyframes llegar { from { opacity: 0; transform: translateY(40px) scale(0.94) rotateX(10deg); filter: blur(8px); } }
    .cabeza { animation: deslizar 0.7s var(--entrar) both; }
    @keyframes deslizar { from { opacity: 0; transform: translateY(12px); filter: blur(6px); } }

    /* Ventana con inclinación 3D que sigue al mouse */
    .marco {
      position: relative; transform-style: preserve-3d;
      transform: perspective(1000px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg));
      transition: transform 0.35s var(--entrar);
    }
    .marco .ventana { animation: llegar 0.9s 0.1s var(--entrar) both; position: relative; overflow: hidden; }
    /* Brillo que cruza la ventana una sola vez al aparecer */
    .marco .ventana::after {
      content: ''; position: absolute; inset: 0; pointer-events: none;
      background: linear-gradient(110deg, transparent 35%, rgb(255 255 255 / 0.8) 50%, transparent 65%);
      transform: translateX(-120%); animation: brillo 1.3s 0.75s ease-in-out both;
    }
    @keyframes brillo { to { transform: translateX(120%); } }

    /* Avisos alrededor de la ventana: vidrio oscuro, un solo acento. Brotan una vez y se quedan quietos. */
    .aviso {
      position: absolute; z-index: 2; display: inline-flex; gap: 0.55rem; align-items: center; white-space: nowrap;
      padding: 0.45rem 0.85rem 0.45rem 0.45rem; border-radius: 0.8rem; font-size: 0.78rem; font-weight: 500; color: #f4f6f8;
      background: rgb(16 20 27 / 0.82); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgb(255 255 255 / 0.12);
      box-shadow: 0 18px 40px rgb(0 0 0 / 0.45);
      transform: translateZ(60px);
      animation: brotar 0.6s var(--entrar) both;
    }
    .aviso i { width: 1.7rem; height: 1.7rem; border-radius: 0.5rem; display: grid; place-items: center; font-size: 0.8rem; color: #0a0d12; background: #7dd3fc; }
    /* p0 a caballo del borde superior: queda bajo el subtítulo y sobre la barra vacía de la ventana */
    .aviso.p0 { top: -1.35rem; right: -2rem; animation-delay: 1s; }
    .aviso.p1 { bottom: -1.4rem; left: -2rem; animation-delay: 1.5s; }
    @keyframes brotar { from { opacity: 0; transform: translateZ(60px) translateY(10px) scale(0.85); } }

    .cabeza { display: flex; gap: 0.9rem; align-items: center; color: #f4f6f8; }
    .cabeza .ico { flex: none; width: 2.6rem; height: 2.6rem; border-radius: 0.75rem; display: grid; place-items: center; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.12); font-size: 1.05rem; color: #7dd3fc; }
    .cabeza strong { display: block; font-size: 1.5rem; font-weight: 500; letter-spacing: -0.035em; line-height: 1.2; }
    .cabeza span { display: block; font-size: 0.9rem; color: #8b95a1; letter-spacing: -0.01em; }

    .ventana { background: #fbfcfd; color: #0f172a; border-radius: 0.9rem; padding: 0 1.25rem 1.25rem; box-shadow: 0 40px 80px rgb(0 0 0 / 0.55), 0 0 0 1px rgb(255 255 255 / 0.1); display: flex; flex-direction: column; gap: 0.85rem; font-size: 0.9rem; }
    .barra { display: flex; gap: 0.35rem; padding: 0.8rem 0 0.2rem; }
    .barra i { width: 0.55rem; height: 0.55rem; border-radius: 50%; background: #e2e8f0; }
    .fila { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .fila em { font-style: normal; color: #64748b; font-variant-numeric: tabular-nums; }
    .fila.total { border-top: 1px solid #e2e8f0; padding-top: 0.6rem; font-size: 0.95rem; }
    .linea { height: 0.5rem; border-radius: 99px; background: #f1f5f9; width: 45%; }
    .linea.larga { width: 75%; }
    .doc { display: flex; flex-direction: column; gap: 0.6rem; }
    .tabla, .asiento { display: grid; grid-template-columns: 1fr auto; gap: 0.4rem 1rem; font-variant-numeric: tabular-nums; }
    .tabla span:nth-child(even) { text-align: right; }
    .asiento { grid-template-columns: 1fr 4.5rem 4.5rem; }
    .asiento span:not(:nth-child(3n+1)) { text-align: right; }
    .asiento .t { font-weight: 600; color: #64748b; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.06em; }
    .chip { align-self: flex-start; display: inline-flex; gap: 0.4rem; align-items: center; padding: 0.3rem 0.7rem; border-radius: 99px; font-size: 0.76rem; font-weight: 600; background: #e0f2fe; color: #0369a1; animation: entrar 0.5s 0.45s both; }
    .chip.ok { background: #dcfce7; color: #15803d; animation: sello 0.55s 1.1s var(--entrar) both; }
    @keyframes sello { from { opacity: 0; transform: scale(1.5) rotate(-6deg); } }
    /* Las filas aparecen una tras otra */
    .tabla span, .asiento span, .doc .fila, .doc .linea { animation: entrar 0.45s both; }
    .doc .fila:first-child { animation-delay: 0.35s; }
    .doc .linea { animation-delay: 0.45s; }
    .tabla span:nth-child(-n+2), .asiento span:nth-child(-n+3) { animation-delay: 0.55s; }
    .tabla span:nth-child(n+3):nth-child(-n+4), .asiento span:nth-child(n+4):nth-child(-n+6) { animation-delay: 0.68s; }
    .tabla span:nth-child(n+5), .asiento span:nth-child(n+7):nth-child(-n+9) { animation-delay: 0.81s; }
    .asiento span:nth-child(n+10) { animation-delay: 0.94s; }
    .doc .fila.total { animation-delay: 0.95s; }
    .chip.alerta { background: #fef3c7; color: #b45309; animation: none; }

    .barras { height: 9rem; display: flex; align-items: flex-end; gap: 0.6rem; padding-top: 0.5rem; }
    .barras span { flex: 1; border-radius: 0.35rem 0.35rem 0.12rem 0.12rem; background: #0f172a; transform-origin: bottom; animation: crecer 0.7s var(--entrar) both; }
    .barras span:nth-child(4) { background: #f59e0b; }
    @keyframes crecer { from { transform: scaleY(0); } }

    .saldos { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    .saldos div { background: #f1f5f9; border-radius: 0.7rem; padding: 0.6rem 0.75rem; }
    .saldos small { display: block; color: #64748b; }
    .saldos b { font-size: 1.1rem; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
    .sube { color: #15803d; }
    .baja { color: #b91c1c; }
    .curva { width: 100%; height: 5.5rem; }
    .curva path { fill: none; stroke: #0284c7; stroke-width: 2.5; stroke-linecap: round; stroke-dasharray: 420; animation: trazar 1.2s ease-out both; }
    @keyframes trazar { from { stroke-dashoffset: 420; } to { stroke-dashoffset: 0; } }

    .embudo { display: flex; flex-direction: column; gap: 0.55rem; }
    .embudo div { display: grid; grid-template-columns: 7rem 1fr 1.5rem; align-items: center; gap: 0.6rem; }
    .embudo i { height: 0.6rem; border-radius: 99px; background: #0f172a; transform-origin: left; animation: crecerX 0.7s var(--entrar) both; }
    .embudo div:last-child i { background: #0284c7; }
    .embudo b { text-align: right; font-variant-numeric: tabular-nums; }
    @keyframes crecerX { from { transform: scaleX(0); } }

    .lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
    .lista li { display: grid; grid-template-columns: 2rem 1fr auto auto; gap: 0.6rem; align-items: center; animation: entrar 0.5s both; }
    .lista .av { width: 2rem; height: 2rem; border-radius: 50%; display: grid; place-items: center; background: #e2e8f0; color: #334155; font-weight: 600; }
    .lista b { font-variant-numeric: tabular-nums; }
    .lista em { font-style: normal; font-size: 0.7rem; font-weight: 600; padding: 0.15rem 0.5rem; border-radius: 99px; }
    .lista em.ok { background: #dcfce7; color: #15803d; }
    .lista em.tarde { background: #fef3c7; color: #b45309; }

    /* Puntos bajo la escena. El botón mide unos 44 px de alto (fácil de tocar); la pastilla es lo que se ve. */
    .puntos { position: relative; z-index: 3; display: flex; margin-top: 1.75rem; }
    .puntos button { padding: 1.15rem 0.4rem; border: 0; background: none; cursor: pointer; }
    .pastilla { display: block; width: 0.5rem; height: 0.5rem; border-radius: 99px; background: rgb(255 255 255 / 0.25); overflow: hidden; transition: width 0.3s var(--entrar), background 0.2s; }
    .puntos button:hover .pastilla { background: rgb(255 255 255 / 0.45); }
    .puntos button.activo .pastilla { width: 2.2rem; background: rgb(255 255 255 / 0.18); }
    .pastilla i { display: block; height: 100%; background: #f4f6f8; transform-origin: left; animation: avance 5s linear both; }
    .pastilla i.quieto { animation-play-state: paused; }
    @keyframes avance { from { transform: scaleX(0); } }
    .puntos button:focus-visible { outline: none; }
    .puntos button:focus-visible .pastilla { outline: 2px solid #7dd3fc; outline-offset: 3px; }

    /* Pie de la vitrina: separado por una línea fina */
    .datos {
      position: absolute; left: 1.75rem; right: 1.75rem; bottom: 1.5rem; z-index: 3;
      margin: 0; padding: 1.1rem 0 0; list-style: none; border-top: 1px solid rgb(255 255 255 / 0.08);
      display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.6rem 1.25rem;
      font-size: 0.76rem; letter-spacing: -0.01em; color: rgb(244 246 248 / 0.7);
    }
    .datos li { display: inline-flex; align-items: center; gap: 0.55rem; white-space: nowrap; animation: deslizar 0.7s 1.1s var(--entrar) both; }
    .datos li:nth-child(2) { animation-delay: 1.25s; }
    .datos li:nth-child(3) { animation-delay: 1.4s; }
    .datos i { width: 1.6rem; height: 1.6rem; display: grid; place-items: center; border-radius: 0.45rem; border: 1px solid rgb(255 255 255 / 0.1); font-size: 0.75rem; color: #7dd3fc; }

    @media (max-width: 900px) {
      :host { padding: 0 1rem 1rem; }
      .vitrina { min-height: 31rem; border-radius: 1.4rem; padding: 4rem 1.25rem 1.5rem; }
      .datos { position: static; width: 100%; margin-top: 1.25rem; }
      .rotulos { top: 1.25rem; left: 1.25rem; right: 1.25rem; }
      .aviso.p0 { right: -0.5rem; }
      .aviso.p1 { left: -0.5rem; }
    }
    @media (max-width: 560px) {
      .aviso { display: none; }
      .escena { width: 100%; gap: 1.5rem; }
      .datos { flex-direction: column; }
    }
    @media (prefers-reduced-motion: reduce) {
      .vitrina, .vitrina *, .vitrina *::after { animation: none !important; transition: none !important; }
      .marco { transform: none; }
    }
  `,
})
export class Presentacion {
  protected readonly escenas: Escena[] = [
    {
      id: 'factura', icono: 'pi pi-file-check', modulo: 'Facturación electrónica', frase: 'Facturas, boletas y guías directo a SUNAT.',
      avisos: [{ icono: 'pi pi-send', texto: 'XML firmado y enviado' }, { icono: 'pi pi-envelope', texto: 'PDF enviado al cliente' }],
    },
    {
      id: 'kardex', icono: 'pi pi-box', modulo: 'Logística', frase: 'Inventario, kardex y compras al día.',
      avisos: [{ icono: 'pi pi-truck', texto: 'Guía de remisión emitida' }, { icono: 'pi pi-download', texto: 'Ingreso: 120 unidades' }],
    },
    {
      id: 'caja', icono: 'pi pi-wallet', modulo: 'Finanzas', frase: 'Caja, bancos, cobros y pagos de un vistazo.',
      avisos: [{ icono: 'pi pi-arrow-down-left', texto: 'Cobro recibido + S/ 1,250' }, { icono: 'pi pi-percentage', texto: 'Detracción calculada' }],
    },
    {
      id: 'ventas', icono: 'pi pi-shopping-cart', modulo: 'Ventas', frase: 'Cotizaciones y clientes de cada vendedor.',
      avisos: [{ icono: 'pi pi-star', texto: 'Nueva cotización' }, { icono: 'pi pi-thumbs-up', texto: 'El cliente aprobó' }],
    },
    {
      id: 'asistencia', icono: 'pi pi-users', modulo: 'Personal', frase: 'Asistencia, horarios y rendiciones.',
      avisos: [{ icono: 'pi pi-clock', texto: 'Ana marcó entrada' }, { icono: 'pi pi-tablet', texto: 'Desde la tableta' }],
    },
    {
      id: 'asiento', icono: 'pi pi-book', modulo: 'Contabilidad', frase: 'Asientos automáticos, libros y estados.',
      avisos: [{ icono: 'pi pi-bolt', texto: 'Asiento automático' }, { icono: 'pi pi-book', texto: 'Libro diario al día' }],
    },
  ];
  protected readonly barras = [72, 45, 88, 30, 60, 95, 52];
  protected readonly etapas = [
    { n: 'Cotizadas', w: 100, c: 24 },
    { n: 'En negociación', w: 62, c: 15 },
    { n: 'Ganadas', w: 38, c: 9 },
  ];
  protected readonly marcas = [
    { n: 'Ana', h: '07:56', t: 'A tiempo', e: 'ok' },
    { n: 'Bruno', h: '08:01', t: 'A tiempo', e: 'ok' },
    { n: 'Carla', h: '08:17', t: 'Tardanza', e: 'tarde' },
    { n: 'Diego', h: '07:49', t: 'A tiempo', e: 'ok' },
  ];

  protected readonly indice = signal(0);
  protected readonly pausado = signal(false);
  protected readonly actual = computed(() => this.escenas[this.indice()]);
  private transcurrido = 0;

  /** Hora de Lima en la esquina de la vitrina (detalle de marca, no depende del reloj del equipo). */
  private readonly formatoHora = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false,
  });
  protected readonly hora = signal(this.formatoHora.format(new Date()));
  protected readonly dosCifras = (n: number) => String(n).padStart(2, '0');

  constructor() {
    // Avanza cada 5 s; se detiene mientras el mouse está encima.
    const t = setInterval(() => {
      this.hora.set(this.formatoHora.format(new Date()));
      if (this.pausado()) return;
      this.transcurrido += 250;
      if (this.transcurrido >= 5000) this.ir((this.indice() + 1) % this.escenas.length);
    }, 250);
    inject(DestroyRef).onDestroy(() => clearInterval(t));
  }

  /** Inclinación 3D de la ventana según dónde esté el mouse (máx. ±7°). */
  protected readonly rx = signal(0);
  protected readonly ry = signal(0);

  protected mover(ev: MouseEvent) {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width - 0.5;
    const y = (ev.clientY - r.top) / r.height - 0.5;
    this.ry.set(Math.round(x * 14 * 10) / 10);
    this.rx.set(Math.round(-y * 14 * 10) / 10);
  }

  protected salir() {
    this.pausado.set(false);
    this.rx.set(0);
    this.ry.set(0);
  }

  protected ir(i: number) {
    this.transcurrido = 0;
    this.indice.set(i);
  }
}
