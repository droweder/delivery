// ============================================================================
// SERVICE WORKER PWA - DISK ENTREGA OFFLINE-FIRST
// Estratégia de Cache e Sincronização em Segundo Plano para Entregadores
// ============================================================================

const CACHE_NAME = 'movedelivery-v6';
const OSM_TILE_CACHE = 'movedelivery-osm-tiles-v1';
const STATIC_ASSETS = ['/', '/manifest.json', '/favicon.svg'];

// 1. INSTALAÇÃO: Armazena o Shell da Aplicação no Cache do Navegador
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Pré-carregando shell PWA para todas as telas');
      return Promise.all(
        STATIC_ASSETS.map((asset) =>
          cache.add(asset).catch((err) => {
            console.warn('[Service Worker] Falha ao pré-carregar', asset, err);
          })
        )
      );
    })
  );
  self.skipWaiting();
});

// 2. ATIVAÇÃO: Limpa versões antigas de caches se houver atualização
self.addEventListener('activate', (event) => {
  const cachesValidos = new Set([CACHE_NAME, OSM_TILE_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (!cachesValidos.has(key)) {
            console.log('[Service Worker] Removendo cache antigo:', key);
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

async function respostaShellOffline() {
  const cachedPath = await caches.match('/');
  if (cachedPath) return cachedPath;
  return new Response(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>MoveDelivery Offline</title></head><body style="font-family:sans-serif;padding:2rem;background:#0f172a;color:#f8fafc"><h1>Sem conexão</h1><p>O MoveDelivery está offline. Reconecte-se para continuar.</p></body></html>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

// 3. FETCH INTERCEPTION: Network-First para navegação/carga e Cache-First para assets buildados
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== 'GET') {
    return;
  }

  // Tiles OpenStreetMap para mapas Leaflet offline (Stale-While-Revalidate seguro)
  if (url.hostname.endsWith('.tile.openstreetmap.org')) {
    event.respondWith(
      caches.open(OSM_TILE_CACHE).then(async (cache) => {
        const cachedTile = await cache.match(event.request);
        const networkPromise = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
              cache.put(event.request, networkResponse.clone()).catch(() => {});
            }
            return networkResponse;
          })
          .catch(() => null);

        if (cachedTile) {
          event.waitUntil(networkPromise);
          return cachedTile;
        }
        const net = await networkPromise;
        if (net) return net;
        return new Response('', { status: 504, statusText: 'Tile offline indisponível' });
      })
    );
    return;
  }

  // Não interceptar outras origens externas (APIs terceiras, Supabase, etc.)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Requisições da API de Carga de Entregador: Network-First com Cache Fallback
  if (url.pathname.includes('/api/entregador/') && url.pathname.includes('/carga')) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.ok) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          console.log('[Service Worker] Sem rede: buscando carga de pedidos do cache');
          return caches.match(event.request);
        })
    );
    return;
  }

  // Demais chamadas /api/: não interceptar nem cachear no Service Worker
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Navegação HTML (SPA em qualquer rota: /pdv, /estoque, /entregador...): Network-First
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse.ok) {
            const cloneRoot = networkResponse.clone();
            const cloneRoute = url.pathname && url.pathname !== '/' ? networkResponse.clone() : null;
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/', cloneRoot).catch(() => {});
              if (cloneRoute) {
                cache.put(url.pathname, cloneRoute).catch(() => {});
              }
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const rota = await caches.match(url.pathname);
          if (rota) return rota;
          return respostaShellOffline();
        })
    );
    return;
  }

  // Assets estáticos (/assets/ com hash): Cache-First / Stale-While-Revalidate
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname === '/manifest.json' ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css')
  ) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          fetch(event.request)
            .then((networkResponse) => {
              if (networkResponse.ok) {
                caches.open(CACHE_NAME).then((cache) => cache.put(event.request, networkResponse));
              }
            })
            .catch(() => {});
          return cachedResponse;
        }

        return fetch(event.request).then((networkResponse) => {
          if (networkResponse.ok) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        });
      })
    );
  }
});

// 4. BACKGROUND SYNC: Disparado pelo navegador quando a rede é restabelecida
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-baixas-entregador') {
    console.log('[Service Worker] Evento de Background Sync disparado! Notificando clientes...');
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'TRIGGER_OFFLINE_SYNC' });
        });
      })
    );
  }
});

// 5. PUSH NOTIFICATIONS
self.addEventListener('push', (event) => {
  let data = {
    title: '🔔 Novo Pedido Atribuído!',
    body: 'Você recebeu um novo pedido na sua rota de entregas.',
    pedidoId: null,
    prioridade: 'ALTA',
    acoes: [
      { action: 'abrir', title: '👀 Ver Pedido' },
      { action: 'fechar', title: '✕ Dispensar' },
    ],
  };

  if (event.data) {
    try {
      const payload = event.data.json();
      data = { ...data, ...payload };
    } catch {
      data.body = event.data.text();
    }
  }

  const targetUrl = data.pedidoId
    ? `/?tab=entregador&pedido=${encodeURIComponent(data.pedidoId)}`
    : data.url || '/?tab=entregador';

  const options = {
    body: data.body || data.corpo,
    icon: 'https://phofwpyxbeulodrzfdjq.supabase.co/storage/v1/object/public/imagens_app/movedelivery_favicom.png',
    badge: 'https://phofwpyxbeulodrzfdjq.supabase.co/storage/v1/object/public/imagens_app/movedelivery_favicom.png',
    tag: `pedido-${data.pedidoId || Date.now()}`,
    vibrate: [300, 100, 300, 100, 400],
    data: {
      url: targetUrl,
      pedidoId: data.pedidoId,
      timestamp: new Date().toISOString(),
    },
    actions: data.acoes || [
      { action: 'abrir', title: '👀 Ver Rota' },
      { action: 'fechar', title: '✕ Fechar' },
    ],
    requireInteraction: data.prioridade === 'URGENTE',
    renotify: true,
  };

  event.waitUntil(
    self.registration
      .showNotification(data.title || data.titulo || '🔔 MoveDelivery: Novo Pedido', options)
      .then(() => {
        return self.clients
          .matchAll({ type: 'window', includeUncontrolled: true })
          .then((clientList) => {
            clientList.forEach((client) => {
              client.postMessage({
                type: 'PUSH_NOTIFICATION_RECEIVED',
                payload: data,
              });
            });
          });
      })
  );
});

// 6. NOTIFICATION CLICK: Foca no pedido específico ao abrir o PWA
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'fechar') {
    return;
  }

  const pedidoId = event.notification.data?.pedidoId || null;
  const targetUrl =
    (event.notification.data && event.notification.data.url) ||
    (pedidoId ? `/?tab=entregador&pedido=${encodeURIComponent(pedidoId)}` : '/?tab=entregador');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'NAVIGATE_TO_PEDIDO',
            pedidoId,
            url: targetUrl,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
