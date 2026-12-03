import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { cargarConfig, getConfig } from './app/core/config/runtime-config';

// Primero se lee /config.json (API y Supabase) y luego arranca Angular.
cargarConfig()
  .then(() => {
    // Despierta el backend mientras la app arranca (en el plan gratis de Render se duerme)
    void fetch(`${getConfig().apiUrl}/health`, { cache: 'no-store' }).catch(() => undefined);
    return bootstrapApplication(App, appConfig);
  })
  .catch((err) => {
    console.error(err);
    const caja = document.createElement('div');
    caja.style.cssText = 'font-family:system-ui;padding:2rem;color:#b91c1c';
    caja.innerHTML = '<h2>COLDWORK no pudo iniciar</h2>';
    const p = document.createElement('p');
    p.textContent = String(err?.message ?? err);
    caja.appendChild(p);
    document.body.replaceChildren(caja);
  });
