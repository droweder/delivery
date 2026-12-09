import React, { useCallback, useEffect, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Lock,
  MinusCircle,
  PlusCircle,
  Wallet,
  X,
} from 'lucide-react';
import type {
  MovimentoCaixaBalcao,
  SessaoCaixaBalcao,
  TotaisEsperadosCaixaBalcao,
  Usuario,
} from '../types';
import {
  empresaExigeAutorizacaoSangria,
  empresaExigeCaixaAbertoParaVender,
  toleranciaDiferencaFechamento,
  valorFundoTrocoPadrao,
} from '../lib/operacaoRegras';
import { useModules } from '../contexts/TenantContext';
import { useFeedback } from './FeedbackSystem';

type ModalCaixa = 'abrir' | 'sangria' | 'suprimento' | 'fechar' | null;

interface Props {
  usuarioLogado?: Usuario | null;
  onStatusChange?: (aberto: boolean, divergente: boolean) => void;
}

function formatarMoeda(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const CaixaBalcaoPdv: React.FC<Props> = ({ usuarioLogado, onStatusChange }) => {
  const { empresa } = useModules();
  const { toast, priorityAlert } = useFeedback();
  const [sessao, setSessao] = useState<SessaoCaixaBalcao | null>(null);
  const [totais, setTotais] = useState<TotaisEsperadosCaixaBalcao | null>(null);
  const [movimentos, setMovimentos] = useState<MovimentoCaixaBalcao[]>([]);
  const [divergente, setDivergente] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [modal, setModal] = useState<ModalCaixa>(null);
  const [processando, setProcessando] = useState(false);

  const [fundoTroco, setFundoTroco] = useState(String(valorFundoTrocoPadrao(empresa)));
  const [valorMov, setValorMov] = useState('');
  const [motivoMov, setMotivoMov] = useState('');
  const [pinGerente, setPinGerente] = useState('');
  const [infDinheiro, setInfDinheiro] = useState('');
  const [infPix, setInfPix] = useState('');
  const [infDebito, setInfDebito] = useState('');
  const [infCredito, setInfCredito] = useState('');
  const [infFiado, setInfFiado] = useState('');
  const [obsFechamento, setObsFechamento] = useState('');

  const exigirCaixa = empresaExigeCaixaAbertoParaVender(empresa);
  const exigirPinSangria = empresaExigeAutorizacaoSangria(empresa);
  const tolerancia = toleranciaDiferencaFechamento(empresa);

  const carregar = useCallback(async () => {
    try {
      const res = await fetch('/api/pdv/caixa/ativo');
      if (!res.ok) return;
      const data = await res.json();
      setSessao(data.sessao || null);
      setTotais(data.totais || null);
      setMovimentos(Array.isArray(data.movimentos) ? data.movimentos : []);
      setDivergente(Boolean(data.divergente));
      if (data.fundoPadrao != null) setFundoTroco(String(data.fundoPadrao));
      onStatusChange?.(Boolean(data.sessao), Boolean(data.divergente));
    } catch {
      /* silencioso — banner re-tenta no próximo ciclo */
    } finally {
      setCarregando(false);
    }
  }, [onStatusChange]);

  useEffect(() => {
    carregar();
    const id = window.setInterval(carregar, 45_000);
    return () => window.clearInterval(id);
  }, [carregar]);

  useEffect(() => {
    setFundoTroco(String(valorFundoTrocoPadrao(empresa)));
  }, [empresa?.id, empresa?.configuracoes?.valorFundoTrocoPadrao]);

  const abrirModalFechar = async () => {
    if (!sessao) return;
    try {
      const res = await fetch(`/api/pdv/caixa/${sessao.id}/resumo`);
      if (res.ok) {
        const data = await res.json();
        setTotais(data.totais || null);
        setInfDinheiro(String(data.totais?.dinheiroEmGaveta ?? 0));
        setInfPix(String(data.totais?.totalPix ?? 0));
        setInfDebito(String(data.totais?.totalCartaoDebito ?? 0));
        setInfCredito(String(data.totais?.totalCartaoCredito ?? 0));
        setInfFiado(String(data.totais?.totalFiadoLiquidado ?? 0));
      }
    } catch {
      /* usa totais em memória */
    }
    setModal('fechar');
  };

  const handleAbrir = async () => {
    setProcessando(true);
    try {
      const res = await fetch('/api/pdv/caixa/abrir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fundoTrocoInicial: Number(String(fundoTroco).replace(',', '.')) || 0 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao abrir caixa');
      toast.sucesso('Caixa do balcão aberto.');
      setModal(null);
      await carregar();
    } catch (err: any) {
      await priorityAlert({ titulo: 'Abrir caixa', mensagem: err.message, nivel: 'critico' });
    } finally {
      setProcessando(false);
    }
  };

  const handleMovimento = async (tipo: 'sangria' | 'suprimento') => {
    if (!sessao) return;
    const valor = Number(String(valorMov).replace(',', '.'));
    if (!Number.isFinite(valor) || valor <= 0) {
      toast.aviso('Informe um valor válido.');
      return;
    }
    if (tipo === 'sangria' && exigirPinSangria && !pinGerente.trim()) {
      toast.aviso('Informe o PIN do gerente para autorizar a sangria.');
      return;
    }
    setProcessando(true);
    try {
      const res = await fetch(`/api/pdv/caixa/${sessao.id}/${tipo}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          valor,
          motivo: motivoMov || undefined,
          pinAutorizacao: pinGerente || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Falha ao registrar ${tipo}`);
      toast.sucesso(tipo === 'sangria' ? 'Sangria registrada.' : 'Suprimento registrado.');
      setValorMov('');
      setMotivoMov('');
      setPinGerente('');
      setModal(null);
      await carregar();
    } catch (err: any) {
      await priorityAlert({ titulo: tipo === 'sangria' ? 'Sangria' : 'Suprimento', mensagem: err.message, nivel: 'critico' });
    } finally {
      setProcessando(false);
    }
  };

  const handleFechar = async () => {
    if (!sessao) return;
    setProcessando(true);
    try {
      const res = await fetch(`/api/pdv/caixa/${sessao.id}/fechar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          totalDinheiroInformado: Number(String(infDinheiro).replace(',', '.')) || 0,
          totalPixInformado: Number(String(infPix).replace(',', '.')) || 0,
          totalCartaoDebitoInformado: Number(String(infDebito).replace(',', '.')) || 0,
          totalCartaoCreditoInformado: Number(String(infCredito).replace(',', '.')) || 0,
          totalFiadoLiquidadoInformado: Number(String(infFiado).replace(',', '.')) || 0,
          observacoes: obsFechamento || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao fechar caixa');
      const diff = Number(data.sessao?.diferencaTotal || 0);
      toast.sucesso(
        data.bateu
          ? `Caixa fechado. Conferência OK (tol. ${formatarMoeda(tolerancia)}).`
          : `Caixa fechado com diferença de ${formatarMoeda(diff)}.`
      );
      setModal(null);
      setObsFechamento('');
      await carregar();
    } catch (err: any) {
      await priorityAlert({ titulo: 'Fechar caixa', mensagem: err.message, nivel: 'critico' });
    } finally {
      setProcessando(false);
    }
  };

  if (carregando) return null;

  return (
    <>
      <div
        className={`px-3 py-2 rounded-xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
          !sessao
            ? exigirCaixa
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-slate-100 border-slate-200 text-slate-700'
            : divergente
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {sessao ? <Wallet className="w-4 h-4 shrink-0" /> : <Lock className="w-4 h-4 shrink-0" />}
          <div className="min-w-0">
            {!sessao ? (
              <span>
                Caixa fechado
                {exigirCaixa ? ' — abra para vender no PDV' : ''}
                {usuarioLogado?.nome ? ` · ${usuarioLogado.nome}` : ''}
              </span>
            ) : divergente ? (
              <span>Caixa divergente (aberto em outro dia) — feche antes de continuar</span>
            ) : (
              <span>
                Caixa aberto · fundo {formatarMoeda(sessao.fundoTrocoInicial)}
                {totais ? ` · gaveta esp. ${formatarMoeda(totais.dinheiroEmGaveta)}` : ''}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {!sessao ? (
            <button
              type="button"
              onClick={() => setModal('abrir')}
              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-black text-[11px] cursor-pointer"
            >
              Abrir caixa
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setValorMov('');
                  setMotivoMov('');
                  setPinGerente('');
                  setModal('sangria');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
              >
                <MinusCircle className="w-3 h-3" /> Sangria
              </button>
              <button
                type="button"
                onClick={() => {
                  setValorMov('');
                  setMotivoMov('');
                  setModal('suprimento');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-800 text-white font-bold text-[11px] cursor-pointer"
              >
                <PlusCircle className="w-3 h-3" /> Suprimento
              </button>
              <button
                type="button"
                onClick={abrirModalFechar}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-black text-[11px] cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" /> Fechar
              </button>
            </>
          )}
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 z-[80] bg-black/40 flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-md bg-[#eaecf0] dark:bg-slate-900 rounded-2xl border border-slate-300 dark:border-slate-700 shadow-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Banknote className="w-4 h-4" />
                {modal === 'abrir' && 'Abrir caixa do balcão'}
                {modal === 'sangria' && 'Sangria'}
                {modal === 'suprimento' && 'Suprimento de troco'}
                {modal === 'fechar' && 'Fechar caixa — conferência'}
              </h3>
              <button type="button" onClick={() => setModal(null)} className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {modal === 'abrir' && (
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                Fundo de troco (R$)
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={fundoTroco}
                  onChange={(e) => setFundoTroco(e.target.value)}
                  className="mt-1 w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </label>
            )}

            {(modal === 'sangria' || modal === 'suprimento') && (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Valor (R$)
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={valorMov}
                    onChange={(e) => setValorMov(e.target.value)}
                    className="mt-1 w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Motivo
                  <input
                    type="text"
                    value={motivoMov}
                    onChange={(e) => setMotivoMov(e.target.value)}
                    className="mt-1 w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    placeholder="Opcional"
                  />
                </label>
                {modal === 'sangria' && exigirPinSangria && (
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                    PIN do gerente
                    <input
                      type="password"
                      inputMode="numeric"
                      value={pinGerente}
                      onChange={(e) => setPinGerente(e.target.value)}
                      className="mt-1 w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      placeholder="Autorização"
                    />
                  </label>
                )}
              </div>
            )}

            {modal === 'fechar' && totais && (
              <div className="space-y-2 text-xs">
                <div className="p-2 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1">
                  <div className="flex justify-between"><span>Pedidos balcão</span><strong>{totais.qtdPedidosBalcao}</strong></div>
                  <div className="flex justify-between"><span>Fiados liquidados</span><strong>{totais.qtdRecebimentosFiado}</strong></div>
                  <div className="flex justify-between"><span>Sangrias</span><strong>{formatarMoeda(totais.totalSangrias)}</strong></div>
                  <div className="flex justify-between"><span>Suprimentos</span><strong>{formatarMoeda(totais.totalSuprimentos)}</strong></div>
                </div>
                {[
                  { label: 'Dinheiro em gaveta', esp: totais.dinheiroEmGaveta, val: infDinheiro, set: setInfDinheiro },
                  { label: 'PIX', esp: totais.totalPix, val: infPix, set: setInfPix },
                  { label: 'Cartão débito', esp: totais.totalCartaoDebito, val: infDebito, set: setInfDebito },
                  { label: 'Cartão crédito', esp: totais.totalCartaoCredito, val: infCredito, set: setInfCredito },
                  { label: 'Fiado liquidado (total)', esp: totais.totalFiadoLiquidado, val: infFiado, set: setInfFiado },
                ].map((row) => (
                  <label key={row.label} className="grid grid-cols-[1fr_auto_7rem] gap-2 items-center font-bold text-slate-700 dark:text-slate-200">
                    <span>{row.label}</span>
                    <span className="text-[10px] text-slate-500">esp. {formatarMoeda(row.esp)}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={row.val}
                      onChange={(e) => row.set(e.target.value)}
                      className="p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </label>
                ))}
                <label className="block font-bold text-slate-600 dark:text-slate-300">
                  Observações
                  <textarea
                    value={obsFechamento}
                    onChange={(e) => setObsFechamento(e.target.value)}
                    className="mt-1 w-full p-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 min-h-[60px]"
                  />
                </label>
                {movimentos.length > 0 && (
                  <div className="max-h-24 overflow-y-auto text-[10px] text-slate-500 space-y-0.5">
                    {movimentos.slice(0, 8).map((m) => (
                      <div key={m.id}>
                        {m.tipo} {formatarMoeda(m.valor)} — {m.motivo || '—'}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 font-bold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={processando}
                onClick={() => {
                  if (modal === 'abrir') void handleAbrir();
                  else if (modal === 'sangria') void handleMovimento('sangria');
                  else if (modal === 'suprimento') void handleMovimento('suprimento');
                  else if (modal === 'fechar') void handleFechar();
                }}
                className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs disabled:opacity-50 cursor-pointer"
              >
                {processando ? 'Salvando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
