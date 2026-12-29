export function registerServiceWorker() {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    const registrar = () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((registration) => {
          console.log('[PWA] ServiceWorker registrado com sucesso no escopo:', registration.scope);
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
  }
}
