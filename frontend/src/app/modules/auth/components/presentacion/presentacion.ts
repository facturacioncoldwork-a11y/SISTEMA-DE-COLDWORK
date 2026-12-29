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
 * no lee datos de ninguna empresa. Los ejemplos usan el rubro (refrigeración industrial). Sin logo todavía.
 */
@Component({
  selector: 'app-presentacion',
  template: `
    <section
      class="vitrina"
      (mouseenter)="pausado.set(true)"
      (mouseleave)="pausado.set(false)"
      (focusin)="pausado.set(true)"
      (focusout)="pausado.set(false)"
      aria-roledescription="carrusel"
      aria-label="Lo que puedes hacer en el sistema"
    >
      @for (e of [actual()]; track e.id) {
        <div class="escena">
          <div class="cabeza">
            <span class="ico"><i [class]="e.icono"></i></span>
            <div>
              <strong>{{ e.modulo }}</strong>
              <span>{{ e.frase }}</span>
            </div>
          </div>

          <div class="ventana" aria-hidden="true">
            @switch (e.id) {
              @case ('factura') {
                <div class="doc">
                  <div class="fila"><b>Factura electrónica</b><em>F001-000248</em></div>
                  <div class="dato"><small>Cliente</small><span>Frigorífico Los Andes S.A.C.</span></div>
                  <div class="tabla">
                    <span>Mantenimiento preventivo, cámara de congelados</span><span>S/ 3,800.00</span>
                    <span>Repuestos</span><span>S/ 1,250.00</span>
                    <span>IGV 18 %</span><span>S/ 909.00</span>
                  </div>
                  <div class="fila total"><b>Total</b><b>S/ 5,959.00</b></div>
                  <span class="chip ok"><i class="pi pi-check-circle"></i> Aceptada por SUNAT</span>
                </div>
              }
              @case ('kardex') {
                <div class="stock">
                  <span class="t">Artículo</span><span class="t">Stock</span>
                  @for (a of articulos; track a.n) {
                    <span class="art">{{ a.n }}</span>
                    <span class="cant" [class.bajo]="a.bajo">
                      <i [style.width.%]="a.nivel"></i><b>{{ a.c }}</b>
                    </span>
                  }
                </div>
                <div class="fila">
                  <span class="muted">Almacén Central</span>
                  <span class="chip alerta"><i class="pi pi-exclamation-triangle"></i> 1 por reponer</span>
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
                      <span>{{ p.n }}</span><i [style.width.%]="p.w"></i><b>{{ p.c }}</b>
                    </div>
                  }
                </div>
                <span class="chip ok"><i class="pi pi-send"></i> Cotización enviada al cliente</span>
              }
              @case ('asistencia') {
                <ul class="lista">
                  @for (m of marcas; track m.n) {
                    <li>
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

          <div class="avisos" aria-hidden="true">
            @for (a of e.avisos; track a.texto) {
              <div [class]="'aviso ' + a.tono"><i [class]="a.icono"></i><span>{{ a.texto }}</span></div>
            }
          </div>
        </div>
      }

      <div class="puntos">
        @for (e of escenas; track e.id; let i = $index) {
          <button
            type="button"
            [class.activo]="i === indice()"
            [attr.aria-label]="'Ver ' + e.modulo"
            [attr.aria-current]="i === indice() ? 'true' : null"
            (click)="ir(i)"
          >
            <span class="pista">
              @if (i === indice()) {
                <i [class.quieto]="pausado() || quieto"></i>
              }
            </span>
          </button>
        }
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block; padding: 1.25rem 1.25rem 1.25rem 0;
      --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
    }
    /* Superficie fría y quieta: una sola luz fija arriba, sin manchas ni rejillas en movimiento. */
    .vitrina {
      position: relative; overflow: hidden; height: 100%; min-height: 34rem; border-radius: 1.5rem;
      background:
        radial-gradient(60rem 28rem at 15% -10%, rgb(56 189 248 / 0.16), transparent 70%),
        #0b1728;
      border: 1px solid rgb(255 255 255 / 0.08);
      display: flex; flex-direction: column; justify-content: center; align-items: center; padding: 3rem 2.5rem 4.5rem;
    }

    .escena { position: relative; width: min(30rem, 100%); display: flex; flex-direction: column; gap: 1.25rem; }
    @keyframes entrar { from { opacity: 0; transform: translateY(8px); } }

    .cabeza { display: flex; gap: 0.85rem; align-items: center; color: #f8fafc; animation: entrar 0.45s var(--ease-out) both; }
    .cabeza .ico { flex: none; width: 2.75rem; height: 2.75rem; border-radius: 0.85rem; display: grid; place-items: center; background: rgb(255 255 255 / 0.1); border: 1px solid rgb(255 255 255 / 0.16); font-size: 1.15rem; }
    .cabeza strong { display: block; font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif; font-size: 1.5rem; font-weight: 500; line-height: 1.2; }
    .cabeza span { display: block; font-size: 0.88rem; color: rgb(226 232 240 / 0.78); text-wrap: pretty; }

    .ventana {
      background: #fff; color: #0f172a; border-radius: 1rem; padding: 1.25rem;
      box-shadow: 0 24px 48px -12px rgb(0 0 0 / 0.5);
      display: flex; flex-direction: column; gap: 0.8rem; font-size: 0.85rem;
      animation: llegar 0.55s 0.06s var(--ease-out) both;
    }
    @keyframes llegar { from { opacity: 0; transform: translateY(16px) scale(0.98); } }

    .fila { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
    .fila em { font-style: normal; color: #64748b; font-variant-numeric: tabular-nums; }
    .fila.total { border-top: 1px solid #e2e8f0; padding-top: 0.6rem; font-size: 0.95rem; }
    .muted { color: #64748b; }
    .doc { display: flex; flex-direction: column; gap: 0.6rem; }
    .dato { display: flex; gap: 0.75rem; align-items: baseline; padding-bottom: 0.6rem; border-bottom: 1px solid #f1f5f9; }
    .dato small { color: #64748b; font-size: 0.75rem; }
    .tabla, .asiento { display: grid; grid-template-columns: 1fr auto; gap: 0.4rem 1rem; font-variant-numeric: tabular-nums; }
    .tabla span:nth-child(even) { text-align: right; white-space: nowrap; }
    .asiento { grid-template-columns: 1fr 4.5rem 4.5rem; }
    .asiento span:not(:nth-child(3n+1)) { text-align: right; }
    .t { font-weight: 700; color: #64748b; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.04em; }

    .chip { align-self: flex-start; display: inline-flex; gap: 0.4rem; align-items: center; padding: 0.3rem 0.7rem; border-radius: 99px; font-size: 0.78rem; font-weight: 600; background: #e0f2fe; color: #0369a1; animation: entrar 0.4s 0.45s var(--ease-out) both; }
    .chip.ok { background: #d1fae5; color: #047857; animation: sello 0.5s 0.9s var(--ease-out) both; }
    .chip.alerta { background: #fef3c7; color: #92400e; }
    /* El único momento con carácter: el sello de aceptación cae una vez. */
    @keyframes sello { from { opacity: 0; transform: scale(1.3) rotate(-4deg); } }

    /* Las filas aparecen una tras otra (60 ms entre cada una). */
    .doc > *, .tabla span, .asiento span, .stock > span, .lista li, .embudo div { animation: entrar 0.4s var(--ease-out) both; }
    .doc > :nth-child(1) { animation-delay: 0.2s; }
    .doc > :nth-child(2) { animation-delay: 0.26s; }
    .tabla span:nth-child(-n+2), .asiento span:nth-child(-n+3), .stock > span:nth-child(-n+2) { animation-delay: 0.32s; }
    .tabla span:nth-child(n+3):nth-child(-n+4), .asiento span:nth-child(n+4):nth-child(-n+6), .stock > span:nth-child(n+3):nth-child(-n+4) { animation-delay: 0.38s; }
    .tabla span:nth-child(n+5), .asiento span:nth-child(n+7):nth-child(-n+9), .stock > span:nth-child(n+5):nth-child(-n+6) { animation-delay: 0.44s; }
    .asiento span:nth-child(n+10), .stock > span:nth-child(n+7):nth-child(-n+8) { animation-delay: 0.5s; }
    .stock > span:nth-child(n+9) { animation-delay: 0.56s; }
    .doc .fila.total { animation-delay: 0.5s; }
    .lista li:nth-child(1), .embudo div:nth-child(1) { animation-delay: 0.2s; }
    .lista li:nth-child(2), .embudo div:nth-child(2) { animation-delay: 0.26s; }
    .lista li:nth-child(3), .embudo div:nth-child(3) { animation-delay: 0.32s; }
    .lista li:nth-child(4) { animation-delay: 0.38s; }

    .stock { display: grid; grid-template-columns: 1fr 7.5rem; gap: 0.55rem 1rem; align-items: center; }
    .stock .art { line-height: 1.3; }
    .cant { display: grid; grid-template-columns: 1fr 2.5rem; align-items: center; gap: 0.5rem; font-variant-numeric: tabular-nums; }
    .cant::before { content: ''; grid-area: 1 / 1; height: 0.4rem; border-radius: 99px; background: #f1f5f9; }
    .cant i { grid-area: 1 / 1; height: 0.4rem; border-radius: 99px; background: #0284c7; transform-origin: left; animation: crecerX 0.6s 0.4s var(--ease-out) both; }
    .cant b { text-align: right; }
    .cant.bajo i { background: #d97706; }
    .cant.bajo b { color: #b45309; }

    .saldos { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    .saldos div { background: #f8fafc; border-radius: 0.7rem; padding: 0.6rem 0.75rem; }
    .saldos small { display: block; color: #64748b; }
    .saldos b { font-size: 1.1rem; font-variant-numeric: tabular-nums; }
    .sube { color: #047857; }
    .baja { color: #b91c1c; }
    .curva { width: 100%; height: 5.5rem; }
    .curva path { fill: none; stroke: #0284c7; stroke-width: 2.5; stroke-linecap: round; stroke-dasharray: 420; animation: trazar 1s 0.2s var(--ease-out) both; }
    @keyframes trazar { from { stroke-dashoffset: 420; } to { stroke-dashoffset: 0; } }

    .embudo { display: flex; flex-direction: column; gap: 0.55rem; }
    .embudo div { display: grid; grid-template-columns: 7rem 1fr 1.5rem; align-items: center; gap: 0.6rem; }
    .embudo i { height: 0.6rem; border-radius: 99px; background: #0284c7; transform-origin: left; animation: crecerX 0.6s 0.3s var(--ease-out) both; }
    .embudo b { text-align: right; font-variant-numeric: tabular-nums; }
    @keyframes crecerX { from { transform: scaleX(0); } }

    .lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
    .lista li { display: grid; grid-template-columns: 2rem 1fr auto auto; gap: 0.6rem; align-items: center; }
    .lista .av { width: 2rem; height: 2rem; border-radius: 50%; display: grid; place-items: center; background: #e0f2fe; color: #0369a1; font-weight: 700; }
    .lista b { font-variant-numeric: tabular-nums; }
    .lista em { font-style: normal; font-size: 0.72rem; font-weight: 700; padding: 0.15rem 0.5rem; border-radius: 99px; }
    .lista em.ok { background: #d1fae5; color: #047857; }
    .lista em.tarde { background: #fef3c7; color: #92400e; }

    /* Avisos: lo que el sistema hizo solo, debajo de la ventana, sin tapar nada. */
    .avisos { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .aviso {
      display: inline-flex; gap: 0.5rem; align-items: center;
      padding: 0.4rem 0.75rem 0.4rem 0.4rem; border-radius: 0.75rem; font-size: 0.8rem; font-weight: 600;
      color: #e2e8f0; background: rgb(255 255 255 / 0.07); border: 1px solid rgb(255 255 255 / 0.12);
      animation: entrar 0.4s var(--ease-out) both;
    }
    .aviso:nth-child(1) { animation-delay: 1.1s; }
    .aviso:nth-child(2) { animation-delay: 1.5s; }
    .aviso i { width: 1.6rem; height: 1.6rem; border-radius: 0.5rem; display: grid; place-items: center; color: #fff; font-size: 0.8rem; }
    .aviso.azul i { background: #0284c7; }
    .aviso.verde i { background: #059669; }
    .aviso.violeta i { background: #6d5bd0; }
    .aviso.ambar i { background: #b45309; }

    /* Puntos: área táctil de 24 px aunque la pista se vea fina. */
    .puntos { position: absolute; bottom: 1.25rem; left: 50%; transform: translateX(-50%); display: flex; }
    .puntos button { display: grid; place-items: center; height: 1.5rem; padding: 0 0.3rem; border: 0; background: none; cursor: pointer; border-radius: 99px; }
    .pista { display: block; width: 0.5rem; height: 0.5rem; border-radius: 99px; background: rgb(255 255 255 / 0.3); overflow: hidden; transition: width 0.3s var(--ease-out), background-color 0.2s ease; }
    .puntos button.activo .pista { width: 2rem; background: rgb(255 255 255 / 0.22); }
    .pista i { display: block; height: 100%; background: #fff; transform-origin: left; animation: avance 5s linear both; }
    .pista i.quieto { animation-play-state: paused; }
    @keyframes avance { from { transform: scaleX(0); } }
    .puntos button:focus-visible { outline: 2px solid #fff; outline-offset: 0; }
    @media (hover: hover) and (pointer: fine) {
      .puntos button:not(.activo):hover .pista { background: rgb(255 255 255 / 0.55); }
    }

    @media (max-width: 900px) {
      :host { padding: 0 1rem 1rem; }
      .vitrina { min-height: 0; padding: 2rem 1.25rem 3.75rem; }
      .cabeza strong { font-size: 1.3rem; }
      .ventana { padding: 1rem; font-size: 0.82rem; }
      .stock { grid-template-columns: 1fr 6rem; }
      .embudo div { grid-template-columns: 6.5rem 1fr 1.5rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .vitrina * { animation-name: aparecer !important; animation-duration: 0.2s !important; animation-delay: 0s !important; }
      .pista i { animation: none !important; transform: scaleX(1); }
      @keyframes aparecer { from { opacity: 0; } }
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
      avisos: [{ icono: 'pi pi-truck', texto: 'Guía de remisión emitida', tono: 'violeta' }, { icono: 'pi pi-download', texto: 'Ingreso: 24 balones R-404A', tono: 'azul' }],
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
  protected readonly articulos = [
    { n: 'Refrigerante R-404A, balón 10.9 kg', c: 42, nivel: 84, bajo: false },
    { n: 'Compresor semihermético 5 HP', c: 2, nivel: 12, bajo: true },
    { n: 'Válvula de expansión termostática', c: 15, nivel: 55, bajo: false },
    { n: 'Panel isotérmico PUR 100 mm (m²)', c: 186, nivel: 70, bajo: false },
  ];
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
  /** Con «reducir movimiento» activo no se avanza solo: se cambia con los puntos. */
  protected readonly quieto = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    // Avanza cada 5 s; se detiene con el mouse encima o con el foco dentro.
    const t = setInterval(() => {
      if (this.pausado() || this.quieto) return;
      this.transcurrido += 250;
      if (this.transcurrido >= 5000) this.ir((this.indice() + 1) % this.escenas.length);
    }, 250);
    inject(DestroyRef).onDestroy(() => clearInterval(t));
  }

  protected ir(i: number) {
    this.transcurrido = 0;
    this.indice.set(i);
  }
}
