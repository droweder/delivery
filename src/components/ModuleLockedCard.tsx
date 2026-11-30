import React from 'react';
import { ArrowLeft, Loader2, Lock, Sparkles, Zap } from 'lucide-react';
import { ModuloSistema } from '../types';
import { DIAS_TRIAL_PADRAO, obterModuloCatalogo } from '../config/modulesCatalog';

interface ModuleLockedCardProps {
  moduloCodigo: ModuloSistema;
  onVoltarInicio: () => void;
  onAbrirMeuPlano?: () => void;
  onIniciarTrial?: (modulo: ModuloSistema) => Promise<void> | void;
  podeIniciarTrial?: boolean;
  jaUsouTrial?: boolean;
  iniciandoTrial?: boolean;
}

export const ModuleLockedCard: React.FC<ModuleLockedCardProps> = ({
  moduloCodigo,
  onVoltarInicio,
  onAbrirMeuPlano,
  onIniciarTrial,
  podeIniciarTrial = false,
  jaUsouTrial = false,
  iniciandoTrial = false,
}) => {
  const moduloInfo = obterModuloCatalogo(moduloCodigo);

  return (
    <div className="max-w-lg mx-auto my-12 bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xl text-center space-y-5">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
        <Lock className="w-7 h-7" />
      </div>

      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">
          <Sparkles className="w-3 h-3" />
          Módulo Adicional
        </span>
        <h2 className="text-lg font-black text-slate-900">
          {moduloInfo?.nome || 'Módulo não habilitado'}
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          {moduloInfo?.descricao ||
            'Este recurso não está incluído no pacote contratado atualmente para esta empresa.'}
        </p>
      </div>

      {moduloInfo && moduloInfo.precoMensalSugerido > 0 && (
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
          <div>
            Disponível como add-on a partir de{' '}
            <strong className="text-slate-900 font-black">
              R$ {moduloInfo.precoMensalSugerido.toFixed(2).replace('.', ',')}/mês
            </strong>
            .
          </div>
          {jaUsouTrial && !podeIniciarTrial && (
            <div className="text-[11px] text-amber-700 font-semibold">
              O período de teste gratuito deste módulo já foi utilizado nesta conta.
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        {podeIniciarTrial && onIniciarTrial && (
          <button
            type="button"
            disabled={iniciandoTrial}
            onClick={() => onIniciarTrial(moduloCodigo)}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-black shadow-md transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {iniciandoTrial ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Zap className="w-4 h-4" />
            )}
            <span>
              {iniciandoTrial ? 'Ativando Teste...' : `Testar Grátis por ${DIAS_TRIAL_PADRAO} Dias`}
            </span>
          </button>
        )}

        {onAbrirMeuPlano && (
          <button
            type="button"
            onClick={onAbrirMeuPlano}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Ver Planos e Contratar Módulo</span>
          </button>
        )}

        <button
          type="button"
          onClick={onVoltarInicio}
          className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-md transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar para o Módulo Principal</span>
        </button>
      </div>
    </div>
  );
};
