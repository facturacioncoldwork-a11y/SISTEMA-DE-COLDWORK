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
  tono: 'azul' | 'verde' | 'violeta' | 'ambar';
}

/**
 * Vitrina animada del lado derecho de las pantallas de entrada (iniciar sesión y crear cuenta).
 * Muestra, una a una, maquetas de lo que hace cada módulo. Todo es dibujo ilustrativo:
 * no lee datos de ninguna empresa. Sin logo ni nombre propio todavía.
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
      <div class="aurora" aria-hidden="true"><span></span><span></span><span></span></div>
      <div class="puntillos" aria-hidden="true"></div>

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
            <div [class]="'aviso p' + $index + ' ' + a.tono">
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
            @if (i === indice()) {
              <i [class.quieto]="pausado()"></i>
            }
          </button>
        }
      </div>
    </section>
  `,
  styles: `
    :host { display: block; padding: 1.25rem 1.25rem 1.25rem 0; }
    .vitrina {
      position: relative; overflow: hidden; height: 100%; min-height: 34rem; border-radius: 1.5rem;
      background: #0b1728; border: 1px solid rgb(255 255 255 / 0.08);
      display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 3rem 2.5rem 4rem;
    }
    .aurora span { position: absolute; border-radius: 50%; filter: blur(60px); opacity: 0.55; animation: flotar 18s ease-in-out infinite alternate; }
    .aurora span:nth-child(1) { width: 26rem; height: 26rem; background: #0ea5e9; top: -8rem; left: -6rem; }
    .aurora span:nth-child(2) { width: 22rem; height: 22rem; background: #6366f1; bottom: -8rem; right: -5rem; animation-duration: 22s; }
    .aurora span:nth-child(3) { width: 16rem; height: 16rem; background: #10b981; top: 40%; left: 45%; opacity: 0.3; animation-duration: 26s; }
    @keyframes flotar { to { transform: translate(4rem, 3rem) scale(1.15); } }

    .puntillos {
      position: absolute; inset: 0; pointer-events: none;
      background-image: radial-gradient(rgb(255 255 255 / 0.13) 1px, transparent 1px); background-size: 22px 22px;
      mask-image: radial-gradient(ellipse at center, #000 20%, transparent 75%);
      animation: deriva 40s linear infinite;
    }
    @keyframes deriva { to { background-position: 220px 110px; } }

    .escena { position: relative; width: min(30rem, 100%); display: flex; flex-direction: column; gap: 1.5rem; }
    @keyframes entrar { from { opacity: 0; transform: translateY(18px) scale(0.98); } }
    @keyframes llegar { from { opacity: 0; transform: translateY(40px) scale(0.92) rotateX(12deg); filter: blur(8px); } }
    .cabeza { animation: deslizar 0.6s cubic-bezier(.2,.8,.2,1) both; }
    @keyframes deslizar { from { opacity: 0; transform: translateX(-24px); filter: blur(6px); } }

    /* Ventana con inclinación 3D que sigue al mouse */
    .marco {
      position: relative; transform-style: preserve-3d;
      transform: perspective(1000px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg));
      transition: transform 0.35s cubic-bezier(.2,.8,.2,1);
    }
    .marco .ventana { animation: llegar 0.8s 0.1s cubic-bezier(.2,.8,.2,1) both; position: relative; overflow: hidden; }
    /* Brillo que cruza la ventana al aparecer */
    .marco .ventana::after {
      content: ''; position: absolute; inset: 0; pointer-events: none;
      background: linear-gradient(110deg, transparent 35%, rgb(255 255 255 / 0.85) 50%, transparent 65%);
      transform: translateX(-120%); animation: brillo 1.3s 0.75s ease-in-out both;
    }
    @keyframes brillo { to { transform: translateX(120%); } }

    /* Avisos flotantes alrededor de la ventana */
    .aviso {
      position: absolute; z-index: 2; display: inline-flex; gap: 0.5rem; align-items: center; white-space: nowrap;
      padding: 0.55rem 0.85rem 0.55rem 0.55rem; border-radius: 0.85rem; font-size: 0.8rem; font-weight: 600; color: #0f172a;
      background: rgb(255 255 255 / 0.92); backdrop-filter: blur(10px);
      box-shadow: 0 14px 34px rgb(0 0 0 / 0.3), 0 0 0 1px rgb(255 255 255 / 0.5);
      transform: translateZ(60px);
      animation: brotar 0.6s cubic-bezier(.3,1.6,.5,1) both, flotarAviso 4s ease-in-out infinite alternate;
    }
    .aviso i { width: 1.8rem; height: 1.8rem; border-radius: 0.55rem; display: grid; place-items: center; color: #fff; font-size: 0.85rem; }
    .aviso.azul i { background: linear-gradient(135deg, #38bdf8, #0284c7); }
    .aviso.verde i { background: linear-gradient(135deg, #34d399, #059669); }
    .aviso.violeta i { background: linear-gradient(135deg, #a78bfa, #6366f1); }
    .aviso.ambar i { background: linear-gradient(135deg, #fbbf24, #d97706); }
    .aviso.p0 { top: -1.4rem; right: -1.6rem; animation-delay: 1s, 1.6s; }
    .aviso.p1 { bottom: -1.5rem; left: -1.8rem; animation-delay: 1.6s, 2.2s; }
    @keyframes brotar { from { opacity: 0; scale: 0.4; } }
    @keyframes flotarAviso { to { translate: 0 -8px; } }
    .cabeza { display: flex; gap: 0.85rem; align-items: center; color: #f8fafc; }
    .cabeza .ico { flex: none; width: 2.75rem; height: 2.75rem; border-radius: 0.85rem; display: grid; place-items: center; background: rgb(255 255 255 / 0.12); border: 1px solid rgb(255 255 255 / 0.18); font-size: 1.15rem; }
    .cabeza strong { display: block; font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif; font-size: 1.5rem; font-weight: 500; }
    .cabeza span { display: block; font-size: 0.88rem; color: rgb(226 232 240 / 0.75); }

    .ventana { background: rgb(255 255 255 / 0.97); color: #0f172a; border-radius: 1rem; padding: 0 1.25rem 1.25rem; box-shadow: 0 30px 60px rgb(0 0 0 / 0.35); display: flex; flex-direction: column; gap: 0.8rem; font-size: 0.85rem; }
    .barra { display: flex; gap: 0.35rem; padding: 0.8rem 0 0.2rem; }
    .barra i { width: 0.6rem; height: 0.6rem; border-radius: 50%; background: #e2e8f0; }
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
    .asiento .t { font-weight: 700; color: #64748b; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; }
    .chip { align-self: flex-start; display: inline-flex; gap: 0.4rem; align-items: center; padding: 0.3rem 0.7rem; border-radius: 99px; font-size: 0.78rem; font-weight: 600; background: #e0f2fe; color: #0369a1; animation: entrar 0.5s 0.45s both; }
    .chip.ok { background: #d1fae5; color: #047857; animation: sello 0.55s 1.1s cubic-bezier(.3,1.6,.5,1) both; }
    @keyframes sello { from { opacity: 0; transform: scale(1.8) rotate(-8deg); } }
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
    .barras span { flex: 1; border-radius: 0.4rem 0.4rem 0.15rem 0.15rem; background: linear-gradient(#38bdf8, #0284c7); transform-origin: bottom; animation: crecer 0.7s cubic-bezier(.2,.8,.2,1) both; }
    .barras span:nth-child(4) { background: linear-gradient(#fbbf24, #d97706); }
    @keyframes crecer { from { transform: scaleY(0); } }

    .saldos { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    .saldos div { background: #f8fafc; border-radius: 0.7rem; padding: 0.6rem 0.75rem; }
    .saldos small { display: block; color: #64748b; }
    .saldos b { font-size: 1.1rem; font-variant-numeric: tabular-nums; }
    .sube { color: #047857; }
    .baja { color: #b91c1c; }
    .curva { width: 100%; height: 5.5rem; }
    .curva path { fill: none; stroke: #0ea5e9; stroke-width: 3; stroke-linecap: round; stroke-dasharray: 420; animation: trazar 1.2s ease-out both; }
    @keyframes trazar { from { stroke-dashoffset: 420; } to { stroke-dashoffset: 0; } }

    .embudo { display: flex; flex-direction: column; gap: 0.55rem; }
    .embudo div { display: grid; grid-template-columns: 7rem 1fr 1.5rem; align-items: center; gap: 0.6rem; }
    .embudo i { height: 0.7rem; border-radius: 99px; background: linear-gradient(90deg, #6366f1, #0ea5e9); transform-origin: left; animation: crecerX 0.7s cubic-bezier(.2,.8,.2,1) both; }
    .embudo b { text-align: right; }
    @keyframes crecerX { from { transform: scaleX(0); } }

    .lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
    .lista li { display: grid; grid-template-columns: 2rem 1fr auto auto; gap: 0.6rem; align-items: center; animation: entrar 0.5s both; }
    .lista .av { width: 2rem; height: 2rem; border-radius: 50%; display: grid; place-items: center; background: #e0e7ff; color: #4338ca; font-weight: 700; }
    .lista b { font-variant-numeric: tabular-nums; }
    .lista em { font-style: normal; font-size: 0.72rem; font-weight: 700; padding: 0.15rem 0.5rem; border-radius: 99px; }
    .lista em.ok { background: #d1fae5; color: #047857; }
    .lista em.tarde { background: #fef3c7; color: #b45309; }

    .puntos { position: absolute; bottom: 1.5rem; left: 50%; transform: translateX(-50%); display: flex; gap: 0.45rem; }
    .puntos button { width: 0.55rem; height: 0.55rem; padding: 0; border: 0; border-radius: 99px; background: rgb(255 255 255 / 0.3); cursor: pointer; overflow: hidden; transition: width 0.3s; }
    .puntos button.activo { width: 2.2rem; background: rgb(255 255 255 / 0.25); }
    .puntos button i { display: block; height: 100%; background: #fff; transform-origin: left; animation: avance 5s linear both; }
    .puntos button i.quieto { animation-play-state: paused; }
    @keyframes avance { from { transform: scaleX(0); } }
    .puntos button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

    @media (max-width: 900px) {
      :host { padding: 0 1rem 1rem; }
      .vitrina { min-height: 32rem; padding: 2.5rem 1.5rem 3.5rem; }
      .aviso { font-size: 0.72rem; }
      .aviso.p0 { right: -0.6rem; }
      .aviso.p1 { left: -0.6rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .vitrina *, .vitrina *::after { animation: none !important; transition: none !important; }
      .marco { transform: none; }
    }
  `,
})
export class Presentacion {
  protected readonly escenas: Escena[] = [
    {
      id: 'factura', icono: 'pi pi-file-check', modulo: 'Facturación electrónica', frase: 'Facturas, boletas y guías directo a SUNAT.',
      avisos: [{ icono: 'pi pi-send', texto: 'XML firmado y enviado', tono: 'azul' }, { icono: 'pi pi-envelope', texto: 'PDF enviado al cliente', tono: 'verde' }],
    },
    {
      id: 'kardex', icono: 'pi pi-box', modulo: 'Logística', frase: 'Inventario, kardex y compras al día.',
      avisos: [{ icono: 'pi pi-truck', texto: 'Guía de remisión emitida', tono: 'violeta' }, { icono: 'pi pi-download', texto: 'Ingreso: 120 unidades', tono: 'azul' }],
    },
    {
      id: 'caja', icono: 'pi pi-wallet', modulo: 'Finanzas', frase: 'Caja, bancos, cobros y pagos de un vistazo.',
      avisos: [{ icono: 'pi pi-arrow-down-left', texto: 'Cobro recibido + S/ 1,250', tono: 'verde' }, { icono: 'pi pi-percentage', texto: 'Detracción calculada', tono: 'ambar' }],
    },
    {
      id: 'ventas', icono: 'pi pi-shopping-cart', modulo: 'Ventas', frase: 'Cotizaciones y clientes de cada vendedor.',
      avisos: [{ icono: 'pi pi-star', texto: 'Nueva cotización', tono: 'violeta' }, { icono: 'pi pi-thumbs-up', texto: 'El cliente aprobó', tono: 'verde' }],
    },
    {
      id: 'asistencia', icono: 'pi pi-users', modulo: 'Personal', frase: 'Asistencia, horarios y rendiciones.',
      avisos: [{ icono: 'pi pi-clock', texto: 'Ana marcó entrada', tono: 'azul' }, { icono: 'pi pi-tablet', texto: 'Desde la tableta', tono: 'violeta' }],
    },
    {
      id: 'asiento', icono: 'pi pi-book', modulo: 'Contabilidad', frase: 'Asientos automáticos, libros y estados.',
      avisos: [{ icono: 'pi pi-bolt', texto: 'Asiento automático', tono: 'ambar' }, { icono: 'pi pi-book', texto: 'Libro diario al día', tono: 'azul' }],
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

  constructor() {
    // Avanza cada 5 s; se detiene mientras el mouse está encima.
    const t = setInterval(() => {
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
