export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const registrar = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        console.log('[PWA] ServiceWorker registrado no escopo:', registration.scope);

        // Garante atualização do SW em todas as telas (não só no load inicial)
        registration.update().catch(() => {});

        // Quando um novo SW estiver waiting, ativa na próxima navegação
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

  // Revalida o SW ao voltar para o app (útil em PWA standalone em qualquer tela)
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
