# COLDWORK Técnicos · app móvil (Android)

App para los técnicos de campo. Usa **el mismo backend** (API NestJS en Render) y **la misma cuenta** que la web: no hay una base de datos ni usuarios aparte.

| Qué | Con qué |
|---|---|
| Pantallas | Angular 22 (standalone + signals) + **Ionic 9** (componentes con aspecto de app Android) |
| App nativa | **Capacitor 9** → proyecto Android en `android/` → APK |
| Cámara y GPS | `@capacitor/camera`, `@capacitor/geolocation` |
| Datos | API `/api/v1` (token de Supabase + `X-Empresa-Id`, igual que la web). Fotos: bucket privado `ope-fotos` |

## Qué hace (v1)

- **Mis órdenes:** las OT donde el técnico está asignado. Primero lo que está en curso, luego por fecha. Si es dueño o admin, también puede ver las de todo el equipo.
- **Orden en campo**, en el mismo orden que el servicio:
  1. **ATS** completo y luego **Empezar**, que guarda la hora de inicio.
  2. Mediciones, diagnóstico, trabajos (un paso por línea: en el informe salen numerados), repuestos y refrigerante.
  3. Fotos de antes, durante y después, con la cámara o la galería, cada una con su comentario opcional. Se comprimen antes de subir.
  4. **Terminar**, que guarda la hora de fin. Luego el cliente **firma con el dedo** y se **Cierra** la orden: recibe su **N.° de informe del año** (0016-2026), que pone la base de datos.
  5. Chat del equipo dentro de la orden.
- **Asistencia:** marcar entrada y salida con GPS o con el código de 6 dígitos de la tablet. La hora la pone el servidor.
- **Sin señal:** la app abre con lo último guardado en el celular. Los cambios del informe quedan *pendientes* y se envían solos al volver la conexión. Cerrar con la firma y subir fotos **sí** necesitan señal.

Las reglas son las mismas de la web y las exige la base de datos: no se empieza sin ATS, no se termina sin trabajos ni sin indicar si el equipo queda operativo, no se cierra sin firma y nombre, y una orden cerrada ya no se cambia.

## Estructura

```
movil/
├── src/app/
│   ├── core/                 lo global (una sola instancia), igual que en frontend/
│   │   ├── config/           runtime-config.ts (lee /config.json)
│   │   ├── supabase/         sesión (Auth) y fotos privadas
│   │   ├── auth/             auth.service.ts · auth.guards.ts (conSesion / sinSesion / conEmpresa)
│   │   ├── api/              api.service.ts · api.interceptor.ts (token + X-Empresa-Id) · errores.ts
│   │   ├── empresa/          empresa actual, rol y áreas
│   │   ├── red/              ¿hay señal?
│   │   └── avisos/           mensajes cortos (toasts)
│   ├── layout/tabs/          pestañas: Órdenes · Asistencia · Perfil
│   ├── shared/components/    firma (con el dedo)
│   └── modules/              UN MÓDULO POR CARPETA
│       ├── auth/views/       login · elegir-empresa · sin-empresa
│       ├── ordenes/          models · data (catálogos) · services (api, store, fotos) · utils · views (lista, detalle) · components
│       ├── asistencia/       services · views/marcar
│       └── perfil/views/
├── android/                  proyecto nativo (Capacitor). SÍ va a git: permisos y versión viven aquí
├── src/demo/                 modo demo: backend simulado en memoria (no va en el APK)
├── public/config.json        API y Supabase (solo datos públicos)
├── scripts/generar-config.mjs
└── capacitor.config.ts
```

## Probar en la PC (navegador)

Requisitos: **Node 24**. Desde `movil/`:

```bash
npm install
```

```bash
npm start
```

Se abre en http://localhost:8100. Usa la vista de celular del navegador (F12, luego el ícono de móvil). Por defecto apunta al backend local (`http://localhost:3000/api`). Para que el backend lo acepte, agrega `http://localhost:8100` a `CORS_ORIGINS` en `backend/.env`.

> **Cuidado: los datos son reales.** El backend local usa la misma base de Supabase que la web. Lo que hagas en localhost (marcar asistencia, cambiar o **cerrar** una orden) queda en la base de verdad. Cerrar una orden no se puede deshacer y gasta un N.° de informe del año. Para revisar pantallas usa `npm run demo`; para probar contra el backend, usa una orden y un cliente de prueba.

## Modo demo (sin backend)

La misma app con datos inventados, para mostrarla o revisarla sin servidor ni cuenta:

```bash
npm run demo
```

Genera `dist-demo/coldwork-tecnicos-demo.html`, **un solo archivo** que se abre con doble clic en el navegador. Funciona así:

- Entra con cualquier correo y contraseña.
- El backend simulado aplica las mismas reglas que la base de datos.
- Todo vive en memoria y vuelve a los datos iniciales al recargar.
- No hace ninguna petición a Internet.

El código del demo está en `src/demo/` y no entra en el APK ni en el build normal.

## APK de prueba

**En GitHub (recomendado), cuando ustedes lo decidan:** cada push que cambia `movil/` solo **revisa** la app (lint, pruebas y build); no arma APK. Para armarlo: GitHub → *Actions* → **App móvil (técnicos)** → *Run workflow* → elige la rama. Al terminar (unos minutos), el APK queda en esa ejecución → *Artifacts* → `coldwork-tecnicos-apk`. Ese APK apunta a `https://coldwork-api.onrender.com/api`. Para usar otra URL, define la variable de repositorio `MOVIL_API_URL`.

**En tu PC** (necesita Android Studio):

```bash
npm run android
```

### Una vez, antes de la primera prueba

0. **Base de datos:** aplica en Supabase la migración `supabase/migrations/20261213000001_informe_numero.sql` **antes** de desplegar el backend nuevo (el backend lee la columna `informe_numero`). Luego, en la web, *Configuración → Informes de servicio*, escribe el último N.° de informe que hicieron en Word este año para seguir esa serie.
1. **CORS en Render:** agrega `https://localhost` a `CORS_ORIGINS` del servicio `coldwork-api`. La app corre dentro del celular con ese origen y, sin él, el backend rechaza todas sus peticiones.
2. **Llave de firma fija** (muy recomendable): sin ella, cada APK sale firmado con una llave distinta y hay que **desinstalar** la versión anterior antes de instalar la nueva. Desinstalar borra los cambios que el técnico todavía no envió. Para crear la llave una sola vez:

   ```bash
   keytool -genkeypair -v -keystore debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
   ```

   Guarda el contenido de `base64 -w0 debug.keystore` como secreto del repositorio `ANDROID_DEBUG_KEYSTORE_BASE64`. No subas el archivo a git.
3. **Cuentas:** el técnico entra con correo y contraseña. Si en la web solo usa Google, necesita una cuenta con contraseña: hoy la app no tiene inicio de sesión con Google.
4. **Instalar en el celular:** descarga el APK y permite *Instalar apps de origen desconocido*.

> Render (plan gratis) se duerme: la primera petición del día puede tardar ~1 minuto. La app espera hasta 75 s y avisa.

## Antes de producción (Play Store)

- Firma de release propia (no la de debug) y `assembleRelease` / `bundleRelease`.
- Ícono y pantalla de inicio con el logo (`npx @capacitor/assets generate`).
- Backend sin dormirse (plan pago o otro hosting).
- Filtro de "mis órdenes" en el servidor (`GET /operaciones/ordenes?mias=1`). Hoy se filtra en el celular, lo que sirve mientras el equipo sea pequeño.
