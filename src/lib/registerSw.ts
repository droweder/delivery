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
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((registration) => {
          console.log('[PWA] ServiceWorker registrado com sucesso no escopo:', registration.scope);
        })
        .catch((err) => {
          console.warn('[PWA] Aviso ao registrar ServiceWorker:', err);
        });
    });
  }
}
