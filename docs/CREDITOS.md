# Créditos de stickers y emojis

Los stickers/emojis son archivos propios en `frontend/public/emojis/<nombre>.svg` (catálogo en `frontend/src/app/shared/components/emoji/iconos.ts`).

Son dibujos de **Noto Emoji** de Google ([googlefonts/noto-emoji](https://github.com/googlefonts/noto-emoji)), licencia **Apache 2.0**, tomados del paquete `@iconify-json/noto` 1.2.10. Esa licencia no exige crédito en pantalla; el texto va en `frontend/public/emojis/LICENSE.txt`.

No usar **Twemoji** ni **Noto animado**: son **CC BY 4.0** y obligan a mostrar el crédito en la app. Por eso se retiraron junto con la línea "Emojis: …" del login.

También se puede usar el link de cualquier página: `<app-emoji url="https://…/sticker.gif" nombre="estrella" />` (si ese link falla, cae al catálogo). Antes de usar una imagen de otra página, revisa que su licencia permita usarla.

El **logo** oficial está en `frontend/public/documentos/logo-coldwork.png` (lo usan el menú y el PDF de la orden de compra). La versión para fondo oscuro, `frontend/public/logo-claro.svg`, la usan iniciar sesión, crear cuenta y elegir empresa.

Los íconos de interfaz (botones y menú) son **PrimeIcons** (MIT).
