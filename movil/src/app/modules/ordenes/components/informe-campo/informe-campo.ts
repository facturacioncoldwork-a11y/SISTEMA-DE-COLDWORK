import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton } from '@ionic/angular/ion-button';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonInput } from '@ionic/angular/ion-input';
import { IonItem } from '@ionic/angular/ion-item';
import { IonLabel } from '@ionic/angular/ion-label';
import { IonList } from '@ionic/angular/ion-list';
import { IonSegment } from '@ionic/angular/ion-segment';
import { IonSegmentButton } from '@ionic/angular/ion-segment-button';
import { IonSelect } from '@ionic/angular/ion-select';
import { IonSelectOption } from '@ionic/angular/ion-select-option';
import { IonTextarea } from '@ionic/angular/ion-textarea';
import { addIcons } from 'ionicons';
import { addOutline, trashOutline } from 'ionicons/icons';
import { MEDICIONES, UNIDADES } from '../../data/catalogos';
import type { Informe, OrdenTrabajo } from '../../models/ordenes.model';
import { OrdenesStore } from '../../services/ordenes-store.service';

/** Mediciones, diagnóstico, trabajos, repuestos y gas. Cada cambio se guarda solo. */
@Component({
  selector: 'app-informe-campo',
  imports: [FormsModule, IonInput, IonTextarea, IonList, IonItem, IonLabel, IonButton, IonIcon, IonSelect, IonSelectOption, IonSegment, IonSegmentButton],
  templateUrl: './informe-campo.html',
  styleUrl: './informe-campo.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InformeCampo {
  private readonly store = inject(OrdenesStore);
  readonly orden = input.required<OrdenTrabajo>();

  protected readonly inf = computed(() => this.orden().informe);
  /** Antes de "Empezar" no se llena (primero el ATS); cerrada ya no se cambia. */
  protected readonly bloqueado = computed(() => this.orden().estado === 'programada' || this.orden().estado === 'cerrada');
  protected readonly mediciones = MEDICIONES;
  protected readonly unidades = UNIDADES;
  protected readonly nuevo = signal({ descripcion: '', cantidad: 1, unidad: 'UND' });

  constructor() {
    addIcons({ addOutline, trashOutline });
  }

  protected cambiar(cambios: Partial<Informe>) {
    if (!this.bloqueado()) this.store.cambiarInforme(this.orden().id, cambios);
  }

  protected valor(clave: string): number | null {
    return this.inf().mediciones.find((m) => m.clave === clave)?.valor ?? null;
  }

  protected medir(clave: string, v: unknown) {
    this.cambiar({ mediciones: this.inf().mediciones.map((m) => (m.clave === clave ? { ...m, valor: aNumero(v) } : m)) });
  }

  protected gas(campo: 'gasCargadoKg' | 'gasRecuperadoKg', v: unknown) {
    this.cambiar({ [campo]: aNumero(v) });
  }

  protected operativo(v: unknown) {
    this.cambiar({ equipoOperativo: v === 'si' ? true : v === 'no' ? false : null });
  }

  protected agregarRepuesto() {
    const r = this.nuevo();
    const cantidad = aNumero(r.cantidad) ?? 0;
    if (!r.descripcion.trim() || cantidad <= 0) return;
    this.cambiar({ repuestos: [...this.inf().repuestos, { descripcion: r.descripcion.trim().slice(0, 200), cantidad, unidad: r.unidad }] });
    this.nuevo.set({ descripcion: '', cantidad: 1, unidad: 'UND' });
  }

  protected quitarRepuesto(i: number) {
    this.cambiar({ repuestos: this.inf().repuestos.filter((_, j) => j !== i) });
  }

  protected editarNuevo(campo: 'descripcion' | 'cantidad' | 'unidad', v: unknown) {
    this.nuevo.update((r) => ({ ...r, [campo]: v ?? '' }));
  }
}

/** "12,5" o "12.5" → 12.5; vacío → null (el teclado del celular puede usar coma). */
export function aNumero(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
