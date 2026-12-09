export async function registrarBackgroundSync(tag: string = 'sync-baixas-entregador'): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const registration = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    if (registration && 'sync' in registration && registration.sync) {
      await registration.sync.register(tag);
      return true;
    }
  } catch (err) {
    console.warn('[PWA] Background Sync não disponível ou recusado:', err);
  }
  return false;
}

export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const registrar = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        console.log('[PWA] ServiceWorker registrado no escopo:', registration.scope);
        registration.update().catch(() => {});
        registration.addEventListener('updatefound', () => {
          const novo = registration.installing;
          if (!novo) return;
          novo.addEventListener('statechange', () => {
            if (novo.state === 'installed' && navigator.serviceWorker.controller) {
              console.log('[PWA] Nova versão disponível; será ativada no próximo reload.');
            }
          });
        });
      })
      .catch((err) => {
        console.warn('[PWA] Aviso ao registrar ServiceWorker:', err);
      });
  };

  if (document.readyState === 'complete') {
    registrar();
  } else {
    window.addEventListener('load', registrar, { once: true });
  }

  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      navigator.serviceWorker.getRegistration().then((reg) => reg?.update().catch(() => {}));
    }
  });
}

export function isPwaStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const media = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return media || iosStandalone;
}
