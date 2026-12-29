import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  MessageSquareText,
  ShieldAlert,
  X,
} from 'lucide-react';

export type ToastTipo = 'sucesso' | 'info' | 'aviso' | 'erro';

export interface ToastOptions {
  tipo?: ToastTipo;
  titulo?: string;
  mensagem: string;
  duracao?: number;
}

interface ToastItem extends Required<Pick<ToastOptions, 'tipo' | 'mensagem' | 'duracao'>> {
  id: string;
  titulo?: string;
  criadoEm: number;
}

export interface ConfirmDialogOptions {
  titulo: string;
  mensagem: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  variante?: 'padrao' | 'perigo' | 'aviso';
}

export interface PromptDialogOptions {
  titulo: string;
  mensagem: string;
  placeholder?: string;
  valorInicial?: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  obrigatorio?: boolean;
}

export interface PriorityAlertOptions {
  titulo: string;
  mensagem: string;
  nivel?: 'critico' | 'alerta';
  textoBotao?: string;
}

export interface ToastFn {
  (options: ToastOptions): void;
  sucesso: (mensagem: string, titulo?: string, duracao?: number) => void;
  erro: (mensagem: string, titulo?: string, duracao?: number) => void;
  aviso: (mensagem: string, titulo?: string, duracao?: number) => void;
  info: (mensagem: string, titulo?: string, duracao?: number) => void;
}

export interface FeedbackContextValue {
  toast: ToastFn;
  confirmDialog: (options: ConfirmDialogOptions) => Promise<boolean>;
  promptDialog: (options: PromptDialogOptions) => Promise<string | null>;
  priorityAlert: (options: PriorityAlertOptions) => Promise<void>;
}

type QueuedModal =
  | {
      kind: 'confirm';
      options: ConfirmDialogOptions;
      resolve: (value: boolean) => void;
    }
  | {
      kind: 'prompt';
      options: PromptDialogOptions;
      resolve: (value: string | null) => void;
    }
  | {
      kind: 'priority';
      options: PriorityAlertOptions;
      resolve: () => void;
    };

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

// Referência imperativa opcional para módulos utilitários fora da árvore React
let imperativeFeedback: FeedbackContextValue | null = null;

export const getFeedbackGlobal = (): FeedbackContextValue | null => imperativeFeedback;

const TOAST_STYLES: Record<
  ToastTipo,
  {
    container: string;
    iconWrap: string;
    bar: string;
    titleColor: string;
    Icon: React.ComponentType<{ className?: string }>;
    defaultTitle: string;
  }
> = {
  sucesso: {
    container:
      'bg-slate-900/90 border-emerald-500/40 text-slate-100 shadow-[0_12px_32px_rgba(16,185,129,0.18)]',
    iconWrap: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    bar: 'bg-emerald-400',
    titleColor: 'text-emerald-300',
    Icon: CheckCircle2,
    defaultTitle: 'Concluído',
  },
  info: {
    container:
      'bg-slate-900/90 border-sky-500/40 text-slate-100 shadow-[0_12px_32px_rgba(14,165,233,0.18)]',
    iconWrap: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    bar: 'bg-sky-400',
    titleColor: 'text-sky-300',
    Icon: Info,
    defaultTitle: 'Informação',
  },
  aviso: {
    container:
      'bg-slate-900/90 border-amber-500/45 text-slate-100 shadow-[0_12px_32px_rgba(245,158,11,0.18)]',
    iconWrap: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    bar: 'bg-amber-400',
    titleColor: 'text-amber-300',
    Icon: AlertTriangle,
    defaultTitle: 'Atenção',
  },
  erro: {
    container:
      'bg-slate-900/90 border-rose-500/45 text-slate-100 shadow-[0_12px_32px_rgba(244,63,94,0.2)]',
    iconWrap: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
    bar: 'bg-rose-400',
    titleColor: 'text-rose-300',
    Icon: AlertOctagon,
    defaultTitle: 'Não foi possível concluir',
  },
};

const MAX_VISIBLE_TOASTS = 4;

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [modalQueue, setModalQueue] = useState<QueuedModal[]>([]);
  const [promptValue, setPromptValue] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const activeModal = modalQueue[0] || null;

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach((t) => window.clearTimeout(t));
      toastTimersRef.current.clear();
    };
  }, []);

  const pushToast = useCallback(
    (options: ToastOptions) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const duracao = options.duracao ?? 4000;
      const item: ToastItem = {
        id,
        tipo: options.tipo || 'info',
        titulo: options.titulo,
        mensagem: options.mensagem,
        duracao,
        criadoEm: Date.now(),
      };

      setToasts((prev) => [...prev.slice(-(MAX_VISIBLE_TOASTS - 1)), item]);

      if (duracao > 0) {
        const timer = window.setTimeout(() => {
          toastTimersRef.current.delete(id);
          dismissToast(id);
        }, duracao);
        toastTimersRef.current.set(id, timer);
      }
    },
    [dismissToast]
  );

  const toast = useMemo<ToastFn>(() => {
    const fn = ((options: ToastOptions) => pushToast(options)) as ToastFn;
    fn.sucesso = (mensagem: string, titulo?: string, duracao?: number) =>
      pushToast({ tipo: 'sucesso', mensagem, titulo, duracao });
    fn.erro = (mensagem: string, titulo?: string, duracao?: number) =>
      pushToast({ tipo: 'erro', mensagem, titulo, duracao });
    fn.aviso = (mensagem: string, titulo?: string, duracao?: number) =>
      pushToast({ tipo: 'aviso', mensagem, titulo, duracao });
    fn.info = (mensagem: string, titulo?: string, duracao?: number) =>
      pushToast({ tipo: 'info', mensagem, titulo, duracao });
    return fn;
  }, [pushToast]);

  const confirmDialog = useCallback((options: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      setModalQueue((prev) => [...prev, { kind: 'confirm', options, resolve }]);
    });
  }, []);

  const promptDialog = useCallback((options: PromptDialogOptions) => {
    return new Promise<string | null>((resolve) => {
      setModalQueue((prev) => [...prev, { kind: 'prompt', options, resolve }]);
    });
  }, []);

  const priorityAlert = useCallback((options: PriorityAlertOptions) => {
    return new Promise<void>((resolve) => {
      setModalQueue((prev) => [...prev, { kind: 'priority', options, resolve }]);
    });
  }, []);

  // Inicializa campos e foco quando muda o modal ativo
  useEffect(() => {
    if (!activeModal) return;
    if (activeModal.kind === 'prompt') {
      setPromptValue(activeModal.options.valorInicial || '');
      setPromptError(null);
      const t = window.setTimeout(() => {
        promptInputRef.current?.focus();
        promptInputRef.current?.select();
      }, 40);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(t);
  }, [activeModal]);

  const shiftModal = useCallback(() => {
    setModalQueue((prev) => prev.slice(1));
  }, []);

  const handleConfirmClose = useCallback(
    (result: boolean) => {
      if (!activeModal || activeModal.kind !== 'confirm') return;
      activeModal.resolve(result);
      shiftModal();
    },
    [activeModal, shiftModal]
  );

  const handlePromptCancel = useCallback(() => {
    if (!activeModal || activeModal.kind !== 'prompt') return;
    activeModal.resolve(null);
    shiftModal();
  }, [activeModal, shiftModal]);

  const handlePromptSubmit = useCallback(() => {
    if (!activeModal || activeModal.kind !== 'prompt') return;
    const trimmed = promptValue.trim();
    if (activeModal.options.obrigatorio && !trimmed) {
      setPromptError('Por favor, informe um texto antes de confirmar.');
      promptInputRef.current?.focus();
      return;
    }
    activeModal.resolve(trimmed || promptValue);
    shiftModal();
  }, [activeModal, promptValue, shiftModal]);

  const handlePriorityAcknowledge = useCallback(() => {
    if (!activeModal || activeModal.kind !== 'priority') return;
    activeModal.resolve();
    shiftModal();
  }, [activeModal, shiftModal]);

  // Suporte a teclado (Esc/Enter) apenas para modais padrão (nunca no Aviso Prioritário!)
  useEffect(() => {
    if (!activeModal || activeModal.kind === 'priority') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (activeModal.kind === 'confirm') handleConfirmClose(false);
        if (activeModal.kind === 'prompt') handlePromptCancel();
      } else if (e.key === 'Enter' && !e.shiftKey) {
        if (document.activeElement === cancelBtnRef.current) {
          e.preventDefault();
          if (activeModal.kind === 'confirm') handleConfirmClose(false);
          if (activeModal.kind === 'prompt') handlePromptCancel();
          return;
        }
        if (activeModal.kind === 'confirm') {
          e.preventDefault();
          handleConfirmClose(true);
        } else if (activeModal.kind === 'prompt') {
          e.preventDefault();
          handlePromptSubmit();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, handleConfirmClose, handlePromptCancel, handlePromptSubmit]);

  const contextValue = useMemo<FeedbackContextValue>(
    () => ({
      toast,
      confirmDialog,
      promptDialog,
      priorityAlert,
    }),
    [toast, confirmDialog, promptDialog, priorityAlert]
  );

  useEffect(() => {
    imperativeFeedback = contextValue;
    return () => {
      if (imperativeFeedback === contextValue) {
        imperativeFeedback = null;
      }
    };
  }, [contextValue]);

  return (
    <FeedbackContext.Provider value={contextValue}>
      {children}

      {/* ===================================================================== */}
      {/* 1. BALÃOZINHOS DE BAIXA PRIORIDADE (TOASTS)                           */}
      {/* ===================================================================== */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-3 right-3 sm:top-auto sm:bottom-4 sm:right-4 z-[100] flex flex-col gap-2.5 w-[calc(100vw-1.5rem)] max-w-sm pointer-events-none"
        >
          {toasts.map((item) => {
            const cfg = TOAST_STYLES[item.tipo];
            const Icon = cfg.Icon;

            return (
              <div
                key={item.id}
                role="status"
                className={`pointer-events-auto relative overflow-hidden rounded-2xl border backdrop-blur-xl px-3.5 py-3 transition-all duration-300 animate-fade-in ${cfg.container}`}
              >
                <div className="flex items-start gap-3">
                  <div className={`p-1.5 rounded-xl border shrink-0 mt-0.5 ${cfg.iconWrap}`}>
                    <Icon className="w-4 h-4" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className={`text-xs font-black tracking-tight ${cfg.titleColor}`}>
                      {item.titulo || cfg.defaultTitle}
                    </p>
                    <p className="text-xs text-slate-200 leading-relaxed mt-0.5 break-words">
                      {item.mensagem}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => dismissToast(item.id)}
                    title="Fechar aviso"
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Barra de tempo regressivo */}
                {item.duracao > 0 && (
                  <div className="absolute left-0 right-0 bottom-0 h-0.5 bg-white/10 overflow-hidden">
                    <div
                      className={`h-full ${cfg.bar} toast-progress-bar`}
                      style={{ animationDuration: `${item.duracao}ms` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. MODAL DE PERGUNTA PADRÃO (CONFIRM & PROMPT)                        */}
      {/* ===================================================================== */}
      {activeModal && (activeModal.kind === 'confirm' || activeModal.kind === 'prompt') && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-md animate-fade-in"
          onClick={() => {
            if (activeModal.kind === 'confirm') handleConfirmClose(false);
            else handlePromptCancel();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.45)] overflow-hidden"
          >
            {(() => {
              const isPrompt = activeModal.kind === 'prompt';
              const variante = isPrompt ? 'padrao' : activeModal.options.variante || 'padrao';
              const headerAccent =
                variante === 'perigo'
                  ? 'bg-rose-500/10 border-rose-500/20 text-rose-500'
                  : variante === 'aviso'
                  ? 'bg-amber-500/10 border-amber-500/20 text-amber-500'
                  : 'bg-blue-500/10 border-blue-500/20 text-blue-500';
              const confirmBtnClass =
                variante === 'perigo'
                  ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/25'
                  : variante === 'aviso'
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/25'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/25';

              return (
                <>
                  <div className="p-5 flex items-start gap-3.5">
                    <div className={`p-2.5 rounded-2xl border shrink-0 ${headerAccent}`}>
                      {isPrompt ? (
                        <MessageSquareText className="w-5 h-5" />
                      ) : variante === 'perigo' ? (
                        <AlertTriangle className="w-5 h-5" />
                      ) : (
                        <HelpCircle className="w-5 h-5" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
                        {activeModal.options.titulo}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed whitespace-pre-line">
                        {activeModal.options.mensagem}
                      </p>

                      {isPrompt && (
                        <div className="mt-3.5 space-y-1.5">
                          <textarea
                            ref={promptInputRef}
                            rows={3}
                            value={promptValue}
                            onChange={(e) => {
                              setPromptValue(e.target.value);
                              if (promptError) setPromptError(null);
                            }}
                            placeholder={activeModal.options.placeholder || 'Digite aqui...'}
                            className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
                          />
                          {promptError && (
                            <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              {promptError}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400">
                            Pressione Enter para confirmar ou Shift+Enter para quebrar linha.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/70 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-end gap-2">
                    <button
                      ref={cancelBtnRef}
                      type="button"
                      onClick={() => (isPrompt ? handlePromptCancel() : handleConfirmClose(false))}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      {activeModal.options.textoCancelar || 'Cancelar'}
                    </button>
                    <button
                      ref={confirmBtnRef}
                      type="button"
                      onClick={() => (isPrompt ? handlePromptSubmit() : handleConfirmClose(true))}
                      className={`px-4 py-2 rounded-xl text-xs font-black shadow-md transition-all active:scale-95 cursor-pointer ${confirmBtnClass}`}
                    >
                      {activeModal.options.textoConfirmar || 'Confirmar'}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. MODAL DE AVISO PRIORITÁRIO (BLOQUEANTE DE ATENÇÃO OBRIGATÓRIA)     */}
      {/* ===================================================================== */}
      {activeModal && activeModal.kind === 'priority' && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
          {(() => {
            const isCritico = (activeModal.options.nivel || 'critico') === 'critico';
            return (
              <div
                role="alertdialog"
                aria-modal="true"
                className={`w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 overflow-hidden shadow-[0_24px_72px_rgba(0,0,0,0.6)] border ${
                  isCritico
                    ? 'border-rose-500/60 ring-2 ring-rose-500/50'
                    : 'border-amber-500/60 ring-2 ring-amber-500/50'
                }`}
              >
                <div
                  className={`px-5 py-3.5 flex items-center gap-2.5 border-b ${
                    isCritico
                      ? 'bg-gradient-to-r from-rose-600 to-rose-700 text-white border-rose-500/50'
                      : 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 border-amber-400/50'
                  }`}
                >
                  <ShieldAlert className="w-5 h-5 shrink-0 animate-pulse" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-black uppercase tracking-widest opacity-90 block">
                      {isCritico ? 'Aviso Prioritário Crítico' : 'Aviso Prioritário'}
                    </span>
                    <h3 className="text-sm font-black tracking-tight truncate">
                      {activeModal.options.titulo}
                    </h3>
                  </div>
                </div>

                <div className="p-5">
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                    {activeModal.options.mensagem}
                  </p>
                </div>

                <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/70 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-end">
                  <button
                    ref={confirmBtnRef}
                    type="button"
                    onClick={handlePriorityAcknowledge}
                    className={`px-5 py-2.5 rounded-xl text-xs font-black shadow-lg transition-all active:scale-95 cursor-pointer ${
                      isCritico
                        ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/30'
                    }`}
                  >
                    {activeModal.options.textoBotao || 'Entendi'}
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </FeedbackContext.Provider>
  );
};

export const useFeedback = (): FeedbackContextValue => {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback deve ser utilizado dentro de <FeedbackProvider>.');
  }
  return ctx;
};

export const useDialog = useFeedback;
export const useToast = () => useFeedback().toast;
