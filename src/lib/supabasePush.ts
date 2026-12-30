import { createClient } from '@supabase/supabase-js';
import { NotificacaoPush, PrioridadeNotificacao } from '../types';

// ============================================================================
// SUPABASE CLIENT & PUSH NOTIFICATION SYSTEM
// Integração de Notificações Push com Web Push (VAPID) & Audio Chime
// ============================================================================

const SUPABASE_URL = (import.meta as any).env?.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';

let supabaseClientInstance: any = null;

export function getSupabaseClient(): any {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return null;
  }
  if (!supabaseClientInstance) {
    supabaseClientInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      db: { schema: 'delivery' },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return supabaseClientInstance;
}

// ----------------------------------------------------------------------------
// SINTETIZADOR DE ÁUDIO (Web Audio API) - Alerta Sonoro de Novo Pedido
// ----------------------------------------------------------------------------
export function playPushChime(prioridade: PrioridadeNotificacao = 'NORMAL') {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    const frequencies =
      prioridade === 'URGENTE'
        ? [659.25, 880.0, 1174.66, 1760.0]
        : [587.33, 880.0, 1174.66];

    frequencies.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + index * 0.12);

      gain.gain.setValueAtTime(0, now + index * 0.12);
      gain.gain.linearRampToValueAtTime(0.35, now + index * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.12 + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + index * 0.12);
      osc.stop(now + index * 0.12 + 0.4);
    });
  } catch (err) {
    console.warn('Não foi possível tocar som de notificação:', err);
  }
}

// ----------------------------------------------------------------------------
// VIBRAÇÃO DO DISPOSITIVO (Motor háptico de celular)
// ----------------------------------------------------------------------------
export function triggerPushVibration(pattern: number[] = [200, 100, 250, 100, 400]) {
  if (typeof window !== 'undefined' && 'navigator' in window && navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch (e) {
      console.warn('Vibração não suportada pelo navegador:', e);
    }
  }
}

// ----------------------------------------------------------------------------
// SOLICITAR PERMISSÃO DE NOTIFICAÇÕES NATIVAS DO NAVEGADOR
// ----------------------------------------------------------------------------
export async function requestPushPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    console.warn('Navegador não suporta a API de Notificações');
    return 'denied';
  }

  if (Notification.permission === 'granted') {
    return 'granted';
  }

  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (err) {
    console.error('Erro ao solicitar permissão de push:', err);
    return 'denied';
  }
}

// ----------------------------------------------------------------------------
// EXIBIR NOTIFICAÇÃO NATIVA (Service Worker ou Notification API)
// ----------------------------------------------------------------------------
export async function showNativePushNotification(notificacao: NotificacaoPush) {
  playPushChime(notificacao.prioridade);
  triggerPushVibration(
    notificacao.prioridade === 'URGENTE' ? [300, 100, 300, 100, 500] : [200, 100, 200]
  );

  const targetUrl = notificacao.pedidoId
    ? `/?tab=entregador&pedido=${encodeURIComponent(notificacao.pedidoId)}`
    : '/?tab=entregador';

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.showNotification) {
        await (reg.showNotification as any)(notificacao.titulo, {
          body: notificacao.corpo,
          icon: '/favicon.svg',
          badge: '/favicon.svg',
          tag: `pedido-${notificacao.pedidoId || Date.now()}`,
          renotify: true,
          requireInteraction: notificacao.prioridade === 'URGENTE',
          data: {
            pedidoId: notificacao.pedidoId,
            url: targetUrl,
          },
          actions: [
            { action: 'abrir', title: '👀 Ver Rota' },
            { action: 'fechar', title: '✕ Dispensar' },
          ],
        });
        return;
      }
    } catch (err) {
      console.warn('Fallback para Notification simples:', err);
    }
  }

  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(notificacao.titulo, {
      body: notificacao.corpo,
      icon: '/favicon.svg',
      tag: `pedido-${notificacao.pedidoId || Date.now()}`,
    });
  }
}

// ----------------------------------------------------------------------------
// CONVERSÃO DE CHAVE VAPID PARA ARRAY DE BYTES (Padrão W3C Web Push)
// ----------------------------------------------------------------------------
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// ----------------------------------------------------------------------------
// INSCREVER DISPOSITIVO NO SERVIÇO DE PUSH DO BACKEND (VAPID Real)
// ----------------------------------------------------------------------------
export async function registerPushDeviceOnServer(entregadorId: string) {
  if (!entregadorId) return null;
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return null;
  }

  try {
    let vapidPublicKey = '';
    const keyRes = await fetch('/api/push/vapid-public-key');
    if (keyRes.ok) {
      const keyData = await keyRes.json();
      vapidPublicKey = keyData.publicKey || '';
    }
    if (!vapidPublicKey) {
      console.warn('[Push] Chave pública VAPID indisponível no servidor.');
      return null;
    }

    const reg = await navigator.serviceWorker.ready;
    if (!reg || !reg.pushManager) {
      return null;
    }

    const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options?.applicationServerKey) {
      const existingKey = new Uint8Array(sub.options.applicationServerKey);
      const keysMatch =
        existingKey.length === applicationServerKey.length &&
        existingKey.every((b, i) => b === applicationServerKey[i]);
      if (!keysMatch) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
      }
    }
    if (!sub) {
      if ('Notification' in window && Notification.permission !== 'granted') {
        return null;
      }
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as any,
      });
    }

    if (!sub || !sub.endpoint) {
      return null;
    }
    let p256dh = '';
    let authKey = '';
    const rawKey = sub.getKey ? sub.getKey('p256dh') : null;
    const rawAuth = sub.getKey ? sub.getKey('auth') : null;
    if (rawKey) {
      p256dh = btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(rawKey))));
    }
    if (rawAuth) {
      authKey = btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(rawAuth))));
    }

    const res = await fetch('/api/push/inscrever', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entregadorId,
        endpoint: sub.endpoint,
        p256dh,
        authKey,
        plataforma: 'WEB',
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      }),
    });

    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('[Push] Não foi possível registrar PushSubscription real:', err);
  }
  return null;
}

// ----------------------------------------------------------------------------
// OBTER HISTÓRICO DE NOTIFICAÇÕES DO ENTREGADOR
// ----------------------------------------------------------------------------
export async function getHistoricoNotificacoes(entregadorId: string): Promise<NotificacaoPush[]> {
  try {
    const res = await fetch(`/api/push/historico/${entregadorId}`);
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.error('Erro ao buscar histórico de notificações:', err);
  }
  return [];
}

// ----------------------------------------------------------------------------
// MARCAR NOTIFICAÇÃO COMO LIDA
// ----------------------------------------------------------------------------
export async function markPushNotificationAsRead(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/push/marcar-lida/${id}`, {
      method: 'POST',
    });
    return res.ok;
  } catch (err) {
    console.error('Erro ao marcar notificação como lida:', err);
    return false;
  }
}
