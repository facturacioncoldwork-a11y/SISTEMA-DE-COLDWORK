# Esta skill dentro del ERP de COLDWORK

Léelo antes del paso 1 del flujo. Manda sobre lo genérico de `SKILL.md` cuando choquen.

## Dónde sí y dónde no

Esta skill está hecha para heroes y landings. Un ERP es otra cosa: la mayoría de sus vistas son tablas y formularios que se usan cien veces al día, y ahí el movimiento cinematográfico estorba.

| Vista | ¿Lleva este tratamiento? | Por qué |
|---|---|---|
| `/login`, `/registro` (`modules/auth`) | **Sí, completo** | Es la puerta: la ve todo el mundo una vez por sesión. |
| `/elegir-empresa` (`modules/empresas/views/elegir-empresa`) | **Sí, sobrio** | Sigue a la entrada; mismo fondo, tipografía y material, sin vitrina. |
| Una futura web pública o landing de la empresa | **Sí, completo** | Es el caso de uso original de la skill. |
| `/tableta` (kiosco de asistencia) | Solo tokens (fondo, tipografía) | Pantalla funcional: legibilidad a distancia antes que efectos. |
| Todo lo que vive dentro del `Shell` (inicio, ventas, logística, contabilidad, reportes, configuración…) | **No** | Velocidad y densidad de datos. Sin entradas animadas, sin video, sin vidrio sobre datos. Solo las transiciones de estado propias de PrimeNG. |

Si te piden "aplicar la skill a todas las vistas", aplica la tabla y di qué dejaste fuera y por qué.

## Cómo construir aquí (paso 1, "Output")

- Proyecto existente: **Angular 22** (standalone + signals) + **PrimeNG 22** (preset `ColdworkPreset`, Aura con primario `sky`). Nada de `index.html` suelto ni librerías por CDN.
- Componentes standalone con su `.scss`. `/login` y `/registro` comparten `views/login/login.scss` y el componente `components/presentacion` (la vitrina).
- **Modo oscuro por pantalla:** `app.config.ts` usa `darkModeSelector: '.dark'` y los tokens de PrimeNG 22 usan `light-dark()`. Basta con poner `class="dark"` en el contenedor de la vista para que inputs, botones, mensajes y popovers salgan oscuros **solo ahí**. No se toca `<html>`.
- Para recolorear un componente de PrimeNG dentro de una vista, sobreescribe sus variables en el contenedor (`--p-button-primary-background`, `--p-inputtext-border-color`, …). No uses `::ng-deep`.
- Animaciones de entrada: clases `.ap` + `--d` con `animation-fill-mode: both` (patrón del ejemplo Agent Wave). El estado de reposo es visible y `prefers-reduced-motion` las apaga.

## Tokens de la entrada

Definidos en `modules/auth/views/login/login.scss`. Reúsalos en cualquier pantalla nueva de este grupo:

| Token | Valor | Uso |
|---|---|---|
| Fondo | `#05070a` | `html`/pantalla completa; igual al borde de la vitrina |
| Texto | `#f4f6f8` | Titulares |
| Apagado | `#8b95a1` | Palabras de acento en serif, lede |
| Bordes | `rgb(255 255 255 / 0.08–0.14)` | Tarjetas, vitrina |
| Acento | `#7dd3fc` (sky-300) | Enlaces, punto del badge, trazo de gráficos. Máx. 3 tipos de elemento |
| Material | vidrio: `rgb(255 255 255 / 0.035)` + `blur(18px)` + borde 10 % | Tarjeta del formulario, filas de empresas |
| Botón principal | blanco sólido, texto `#0a0a0a`, radio 10px | Una sola acción principal por pantalla |

Tipografía: **Inter** (ya cargada) para todo; **Instrument Serif italic** solo para 1–3 palabras de acento, en el color apagado. Ambas desde Google Fonts en `src/index.html`. No agregues una tercera familia.

## Media

- Sin videos de CDNs ajenos en la entrada: un tercero vería cada visita al login y el enlace puede morir. Si alguien quiere video, se descarga y se sirve desde `frontend/public/media/` con `poster`.
- La señal visual de la entrada es la **vitrina** (`presentacion.ts`): maquetas del producto dibujadas en HTML (técnica *In-page product UI mockup* de `references/techniques/layout-and-ui.md`). Son dibujos: no leen datos.

## Marca y textos

- La entrada **no lleva nombre ni logo** (commit `d48198d`: "el sistema aún no tiene nombre propio"). No lo vuelvas a poner sin que lo pidan.
- Español de Perú: montos `S/ 1,250.00`, "céntimo", "IGV 18 %", "RUC".
- Solo funciones que existen: compruébalo en `supabase/migrations/` o en el módulo antes de escribirlo. Nunca cifras inventadas ("+4,2 M de usuarios").

## Verificar (paso 5)

```bash
cd frontend && npm start
```

Luego, con Playwright (viene instalado en las sesiones en la nube):

```bash
python .claude/skills/motionsites-web-builder/scripts/shoot.py http://localhost:4200/login shots/
```

- En local aparece la insignia roja "Invalid PrimeUI License" cuando `primeLicense` está vacío en `public/config.json`. No es un fallo de diseño.
- `/elegir-empresa` necesita sesión: para mirarla sin backend, simula la sesión de Supabase en `localStorage` y responde `/api/v1/...` con `page.route()`.
