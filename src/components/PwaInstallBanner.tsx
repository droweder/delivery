import React, { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'movedelivery_pwa_install_dismissed';

function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const media = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return media || iosStandalone;
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome/.test(ua);
  return isIOS && (isSafari || /Safari/.test(ua));
}

/** Banner de instalação PWA disponível em qualquer tela do app. */
export const PwaInstallBanner: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visivel, setVisivel] = useState(false);
  const [dicaIos, setDicaIos] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isStandaloneDisplay()) return;
    if (localStorage.getItem(DISMISS_KEY) === '1') return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setVisivel(true);
      setDicaIos(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    if (isIosSafari()) {
      setDicaIos(true);
      setVisivel(true);
    }

    const onAppInstalled = () => {
      setVisivel(false);
      setDeferredPrompt(null);
      localStorage.setItem(DISMISS_KEY, '1');
    };
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (!visivel) return null;

  const dispensar = () => {
    localStorage.setItem(DISMISS_KEY, '1');
    setVisivel(false);
  };

  const instalar = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (choice.outcome === 'accepted') {
      setVisivel(false);
      localStorage.setItem(DISMISS_KEY, '1');
    }
  };

  return (
    <div className="fixed bottom-3 left-3 right-3 z-[60] sm:left-auto sm:right-4 sm:max-w-sm pointer-events-none">
      <div
        className="pointer-events-auto rounded-2xl border border-slate-700/80 bg-slate-900/95 text-white shadow-xl backdrop-blur-md p-3 flex gap-3 items-start"
        role="dialog"
        aria-label="Instalar aplicativo"
      >
        <div className="p-2 rounded-xl bg-sky-500/20 text-sky-300 shrink-0">
          <Download className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-xs font-black leading-tight">Usar como aplicativo</p>
          <p className="text-[11px] text-slate-300 leading-snug">
            {dicaIos && !deferredPrompt
              ? 'No iPhone/iPad: toque em Compartilhar e depois em “Adicionar à Tela de Início”.'
              : 'Instale o MoveDelivery para abrir em tela cheia, com atalhos e uso offline básico em todas as telas.'}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {deferredPrompt && (
              <button
                type="button"
                onClick={instalar}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-black cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Instalar
              </button>
            )}
            {dicaIos && !deferredPrompt && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 text-slate-200 text-[11px] font-bold">
                <Share className="w-3 h-3" />
                Compartilhar → Tela de Início
              </span>
            )}
            <button
              type="button"
              onClick={dispensar}
              className="px-2 py-1 rounded-lg text-slate-400 hover:text-white text-[11px] font-bold cursor-pointer"
            >
              Agora não
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dispensar}
          className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer shrink-0"
          aria-label="Fechar"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
