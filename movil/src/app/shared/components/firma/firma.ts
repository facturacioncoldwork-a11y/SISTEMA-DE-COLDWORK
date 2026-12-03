import { ChangeDetectionStrategy, Component, ElementRef, output, viewChild } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';

/** Firma con el dedo. Emite la imagen PNG al soltar (null al borrar). */
@Component({
  selector: 'app-firma',
  imports: [IonButton, IonIcon],
  template: `
    <div class="caja">
      <canvas
        #lienzo
        (pointerdown)="empezar($event)"
        (pointermove)="mover($event)"
        (pointerup)="terminar()"
        (pointercancel)="terminar()"
        (pointerleave)="terminar()"
      ></canvas>
      <span class="linea">Firma del cliente</span>
      <ion-button class="borrar" size="small" fill="clear" color="medium" (click)="limpiar()">
        <ion-icon slot="start" name="trash-outline" /> Borrar
      </ion-button>
    </div>
  `,
  styles: `
    .caja { position: relative; border: 1.5px dashed #94a3b8; border-radius: 14px; background: #fff; }
    canvas { display: block; width: 100%; height: 12rem; touch-action: none; }
    .linea { position: absolute; left: 1rem; right: 1rem; bottom: 1.6rem; border-top: 1px solid #cbd5e1; font-size: 0.72rem;
      color: #64748b; padding-top: 0.2rem; pointer-events: none; }
    .borrar { position: absolute; top: 0.2rem; right: 0.2rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Firma {
  readonly firmada = output<string | null>();
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private ctx: CanvasRenderingContext2D | null = null;
  private dibujando = false;
  private trazo = false;

  constructor() {
    addIcons({ trashOutline });
  }

  /** Se prepara al primer toque: así el tamaño es el real aunque la pestaña estuviera oculta. */
  private preparar(): CanvasRenderingContext2D {
    const c = this.lienzo().nativeElement;
    const escala = window.devicePixelRatio || 1;
    if (!this.ctx || c.width !== Math.round(c.offsetWidth * escala)) {
      c.width = Math.round(c.offsetWidth * escala);
      c.height = Math.round(c.offsetHeight * escala);
      this.ctx = c.getContext('2d')!;
      this.ctx.scale(escala, escala);
      this.ctx.lineWidth = 2.4;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.strokeStyle = '#0b1b2b';
      this.trazo = false;
    }
    return this.ctx;
  }

  protected empezar(e: PointerEvent) {
    const ctx = this.preparar();
    this.dibujando = true;
    ctx.beginPath();
    ctx.moveTo(e.offsetX, e.offsetY);
  }

  protected mover(e: PointerEvent) {
    if (!this.dibujando || !this.ctx) return;
    this.ctx.lineTo(e.offsetX, e.offsetY);
    this.ctx.stroke();
    this.trazo = true;
  }

  protected terminar() {
    if (!this.dibujando) return;
    this.dibujando = false;
    if (this.trazo) this.firmada.emit(aPng(this.lienzo().nativeElement));
  }

  protected limpiar() {
    const c = this.lienzo().nativeElement;
    this.ctx?.clearRect(0, 0, c.width, c.height);
    this.trazo = false;
    this.firmada.emit(null);
  }
}

/** La base acepta firmas de hasta ~300 KB: si sale más pesada (pantallas muy densas), se reduce. */
const MAX_FIRMA = 280_000;

function aPng(c: HTMLCanvasElement): string {
  let url = c.toDataURL('image/png');
  let ancho = c.width;
  while (url.length > MAX_FIRMA && ancho > 300) {
    ancho = Math.round(ancho / 2);
    const chico = document.createElement('canvas');
    chico.width = ancho;
    chico.height = Math.round((c.height * ancho) / c.width);
    chico.getContext('2d')!.drawImage(c, 0, 0, chico.width, chico.height);
    url = chico.toDataURL('image/png');
  }
  return url;
}
