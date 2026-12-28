# Instrucciones para Claude

## Diseño de interfaces (obligatorio)

Para cualquier página, pantalla, componente o rediseño (frontend Angular, app móvil, landing, dashboard)
usa las skills de `.claude/skills/`. El objetivo es que nada se vea "hecho por IA".

| Skill | Cuándo |
|---|---|
| `impeccable` | Siempre que se diseñe, rediseñe, pula o critique UI. Es la skill principal. |
| `no-ai-design-slop` | En paralelo, como filtro durante la implementación. |
| `emil-design-eng` | Al añadir o tocar animaciones, transiciones, hover/press, modales, toasts, dropdowns. |
| `audit-ai-design-slop` | Revisión final o cuando se pida una auditoría sin editar. |

Reglas:

- Este sistema es una herramienta de trabajo (modo *Operate*): precisión, densidad útil y consistencia
  antes que decoración. Respeta el tema PrimeNG/PrimeUIX existente salvo que se pida un rediseño.
- Nada de métricas, testimonios, logos o datos inventados.
- Verifica el resultado renderizado (Playwright está disponible) en escritorio y móvil antes de dar por terminado.
- Para logos o identidad de marca, avisar: la skill `logo-design`
  (github.com/kaankiziltug/logo-design-skill) no está instalada aquí por su tamaño; instalarla solo cuando haga falta.
