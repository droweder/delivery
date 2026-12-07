import React, { useEffect, useState } from 'react';
import { CaixaBalcao, Empresa, TurnoEntregador } from '../types';
import { formatarDataHora, formatarMoeda } from '../lib/thermalPrinter';
import { regrasOperacaoDaEmpresa } from '../lib/operacaoRegras';
import { useFeedback } from './FeedbackSystem';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { History, Lock, RefreshCw, Store } from 'lucide-react';
import { DataTable, DataTableColumn } from './DataTable';

interface Props {
  empresa?: Empresa | null;
  turnos?: TurnoEntregador[];
  isModal?: boolean;
  onCaixaAlterado?: (aberto: boolean) => void;
}

type AbaCaixaBalcao = 'atual' | 'historico';

export const CaixaBalcaoModulo: React.FC<Props> = ({
  empresa,
  turnos = [],
  isModal = false,
  onCaixaAlterado,
}) => {
  const { toast, confirmDialog } = useFeedback();
  const regrasOp = regrasOperacaoDaEmpresa(empresa);

  const [aba, setAba] = useState<AbaCaixaBalcao>('atual');
  const [caixaBalcaoAtual, setCaixaBalcaoAtual] = useState<CaixaBalcao | null>(null);
  const [historicoCaixaBalcao, setHistoricoCaixaBalcao] = useState<CaixaBalcao[]>([]);
  const [saldoInicialBalcao, setSaldoInicialBalcao] = useState<string>('100');
  const [obsAberturaBalcao, setObsAberturaBalcao] = useState('');
  const [movTipoBalcao, setMovTipoBalcao] = useState<'SUPRIMENTO' | 'SANGRIA'>('SANGRIA');
  const [movValorBalcao, setMovValorBalcao] = useState('');
  const [movDescBalcao, setMovDescBalcao] = useState('');
  const [saldoContadoBalcao, setSaldoContadoBalcao] = useState('');
  const [justificativaBalcao, setJustificativaBalcao] = useState('');
  const [revelarBalcao, setRevelarBalcao] = useState(false);
  const [salvandoBalcao, setSalvandoBalcao] = useState(false);

  const carregarCaixaBalcao = async () => {
    try {
      const [resAtual, resHist] = await Promise.all([
        fetch('/api/caixa-balcao/atual'),
        fetch('/api/caixa-balcao/historico'),
      ]);
      if (resAtual.ok) {
        const d = await resAtual.json();
        const caixa = d.caixa || null;
        setCaixaBalcaoAtual(caixa);
        onCaixaAlterado?.(Boolean(caixa));
      }
      if (resHist.ok) {
        const h = await resHist.json();
        setHistoricoCaixaBalcao(Array.isArray(h) ? h : []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    carregarCaixaBalcao();
  }, []);

  const handleAbrirCaixaBalcao = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoBalcao(true);
    try {
      const res = await fetch('/api/caixa-balcao/abrir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          saldoInicial: Number(saldoInicialBalcao) || 0,
          observacoes: obsAberturaBalcao.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao abrir caixa de balcão.');
      setObsAberturaBalcao('');
      toast.sucesso('Caixa Central de Balcão aberto!');
      await carregarCaixaBalcao();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setSalvandoBalcao(false);
    }
  };

  const handleMovimentarCaixaBalcao = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(movValorBalcao);
    if (!Number.isFinite(val) || val <= 0 || !movDescBalcao.trim()) {
      toast.aviso('Informe valor positivo e descrição para a movimentação.');
      return;
    }
    setSalvandoBalcao(true);
    try {
      const res = await fetch('/api/caixa-balcao/movimentar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: movTipoBalcao,
          valor: val,
          descricao: movDescBalcao.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao movimentar caixa.');
      setMovValorBalcao('');
      setMovDescBalcao('');
      toast.sucesso(`${movTipoBalcao} de ${formatarMoeda(val)} registrado!`);
      await carregarCaixaBalcao();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setSalvandoBalcao(false);
    }
  };

  const handleFecharCaixaBalcao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caixaBalcaoAtual) return;
    if (saldoContadoBalcao.trim() === '' || !Number.isFinite(Number(saldoContadoBalcao))) {
      toast.aviso('Conferência cega: digite o valor contado em dinheiro na gaveta.');
      return;
    }
    const contado = Number(saldoContadoBalcao);
    const diff = Number((contado - caixaBalcaoAtual.saldoEsperadoDinheiro).toFixed(2));
    if (regrasOp.conferenciaCegaNoFechamento && !revelarBalcao) {
      setRevelarBalcao(true);
      if (regrasOp.exigirJustificativaDivergencia && Math.abs(diff) > 0.009 && !justificativaBalcao.trim()) {
        toast.aviso(`Divergência de ${formatarMoeda(diff)} detectada. Informe a justificativa obrigatória.`);
        return;
      }
    }
    if (regrasOp.exigirJustificativaDivergencia && Math.abs(diff) > 0.009 && !justificativaBalcao.trim()) {
      toast.aviso('Informe a justificativa da divergência antes de fechar.');
      return;
    }

    const turnosAbertos = turnos.filter((t) => t.status === 'EM_ANDAMENTO');
    if (regrasOp.alertarTurnosAbertosNoFechamentoBalcao && turnosAbertos.length > 0) {
      const nomes = turnosAbertos.map((t) => t.entregadorNome).filter(Boolean).join(', ');
      const confirmarFechamentoBalcao = await confirmDialog({
        titulo: 'Turnos de Entregadores Ainda Abertos',
        mensagem: `Ainda há ${turnosAbertos.length} turno(s) de entregador(es) em aberto${nomes ? ` (${nomes})` : ''}.\n\nDeseja fechar o Caixa Central de Balcão mesmo assim?`,
        textoConfirmar: 'Fechar Caixa Mesmo Assim',
        variante: 'aviso',
      });
      if (!confirmarFechamentoBalcao) return;
    }

    setSalvandoBalcao(true);
    try {
      const res = await fetch('/api/caixa-balcao/fechar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caixaId: caixaBalcaoAtual.id,
          saldoInformadoDinheiro: contado,
          justificativaDivergencia: justificativaBalcao.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao fechar caixa de balcão.');
      setSaldoContadoBalcao('');
      setJustificativaBalcao('');
      setRevelarBalcao(false);
      toast.sucesso('Caixa Central de Balcão fechado e salvo!');
      await carregarCaixaBalcao();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setSalvandoBalcao(false);
    }
  };

  const tabs: TabItem<AbaCaixaBalcao>[] = [
    { id: 'atual', label: caixaBalcaoAtual ? 'Caixa Atual (Aberto)' : 'Caixa Atual', icon: Store },
    { id: 'historico', label: 'Histórico', badge: historicoCaixaBalcao.length, icon: History },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      {isModal ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <SegmentedTabs tabs={tabs} activeTab={aba} onChange={setAba} size="sm" />
          <button
            type="button"
            onClick={carregarCaixaBalcao}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold transition-all cursor-pointer"
            title="Atualizar dados do caixa"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Atualizar</span>
          </button>
        </div>
      ) : (
        <>
          <TopBarActions>
            <button
              type="button"
              onClick={carregarCaixaBalcao}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition-all cursor-pointer"
              title="Atualizar dados do caixa"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </TopBarActions>

          <TopBarTabs>
            <SegmentedTabs tabs={tabs} activeTab={aba} onChange={setAba} variant="topbar" size="sm" />
          </TopBarTabs>
        </>
      )}

      {aba === 'atual' && (
        <div className="space-y-4">
          {!caixaBalcaoAtual ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-lg mx-auto space-y-4 shadow-xs">
              <div className="flex items-center gap-2 text-slate-900 font-black text-sm">
                <Store className="w-5 h-5 text-emerald-600" />
                <span>Abrir Caixa Central de Balcão</span>
              </div>
              <p className="text-xs text-slate-500">
                Controle fundo de troco da loja, vendas de retirada no balcão, recebimentos, suprimentos, sangrias e fechamento cego.
              </p>
              <form onSubmit={handleAbrirCaixaBalcao} className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fundo de Troco Inicial (R$) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={saldoInicialBalcao}
                    onChange={(e) => setSaldoInicialBalcao(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-300 font-mono font-black text-base"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Observações de Abertura</label>
                  <input
                    type="text"
                    value={obsAberturaBalcao}
                    onChange={(e) => setObsAberturaBalcao(e.target.value)}
                    placeholder="Ex: Caixa manhã / operador PDV 01"
                    className="w-full p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <button
                  type="submit"
                  disabled={salvandoBalcao}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-sm cursor-pointer"
                >
                  {salvandoBalcao ? 'Abrindo...' : 'Abrir Caixa do Balcão'}
                </button>
              </form>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 bg-[#eaecf0] rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <div>
                    <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                      <Store className="w-4 h-4 text-emerald-600" />
                      <span>Caixa Central Aberto — {caixaBalcaoAtual.operadorNome}</span>
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      Aberto em {formatarDataHora(caixaBalcaoAtual.abertoEm)} • Troco Inicial: {formatarMoeda(caixaBalcaoAtual.saldoInicial)}
                    </span>
                  </div>
                </div>

                <form onSubmit={handleMovimentarCaixaBalcao} className="p-3 bg-white rounded-xl border border-slate-200 space-y-2.5 text-xs">
                  <div className="font-bold text-slate-800">Lançar Suprimento ou Sangria</div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <select
                      value={movTipoBalcao}
                      onChange={(e) => setMovTipoBalcao(e.target.value as 'SUPRIMENTO' | 'SANGRIA')}
                      className="p-2 rounded-lg border border-slate-300 font-bold"
                    >
                      <option value="SANGRIA">➖ Sangria (Retirada)</option>
                      <option value="SUPRIMENTO">➕ Suprimento (Reforço)</option>
                    </select>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder="Valor R$"
                      value={movValorBalcao}
                      onChange={(e) => setMovValorBalcao(e.target.value)}
                      className="p-2 rounded-lg border border-slate-300 font-mono font-bold"
                    />
                    <input
                      type="text"
                      placeholder="Motivo (ex: depósito, troco)"
                      value={movDescBalcao}
                      onChange={(e) => setMovDescBalcao(e.target.value)}
                      className="sm:col-span-2 p-2 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={salvandoBalcao}
                      className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                    >
                      Registrar Movimento
                    </button>
                  </div>
                </form>

                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="p-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                    Movimentações da Gaveta ({caixaBalcaoAtual.movimentacoes?.length || 0})
                  </div>
                  {!caixaBalcaoAtual.movimentacoes || caixaBalcaoAtual.movimentacoes.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">Nenhum suprimento ou sangria registrado neste turno.</div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto text-xs">
                      {caixaBalcaoAtual.movimentacoes.map((m) => (
                        <div key={m.id} className="p-2.5 flex items-center justify-between">
                          <div>
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold text-[10px] mr-2 ${
                                m.tipo === 'SUPRIMENTO' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {m.tipo}
                            </span>
                            <span className="font-semibold text-slate-800">{m.descricao}</span>
                            <span className="block text-[10px] text-slate-400">
                              {formatarDataHora(m.criadoEm)} • {m.usuarioNome}
                            </span>
                          </div>
                          <span className={`font-mono font-black ${m.tipo === 'SUPRIMENTO' ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {m.tipo === 'SUPRIMENTO' ? '+' : '-'}{formatarMoeda(m.valor)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#eaecf0] rounded-xl border border-slate-200 p-4 space-y-3">
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-slate-700" />
                  <span>Fechamento Cego do Caixa Central</span>
                </h4>

                <form onSubmit={handleFecharCaixaBalcao} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      Dinheiro Físico Contado na Gaveta (R$) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Digite exatamente o valor contado..."
                      value={saldoContadoBalcao}
                      onChange={(e) => setSaldoContadoBalcao(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-slate-300 bg-white font-mono font-black text-base"
                    />
                  </div>

                  {!revelarBalcao ? (
                    <div className="p-3 rounded-xl bg-slate-900 text-slate-200 text-[11px] flex items-center justify-between gap-2">
                      <span>🔒 Valores esperados ocultos (Conferência Cega).</span>
                      <button
                        type="button"
                        disabled={saldoContadoBalcao.trim() === ''}
                        onClick={() => setRevelarBalcao(true)}
                        className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-black disabled:opacity-40 cursor-pointer"
                      >
                        Conferir
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-900 text-white font-mono text-[11px] space-y-1">
                      <div className="flex justify-between"><span>Saldo Inicial:</span><span>{formatarMoeda(caixaBalcaoAtual.saldoInicial)}</span></div>
                      <div className="flex justify-between text-emerald-300"><span>Vendas Balcão (Dinheiro):</span><span>+{formatarMoeda(caixaBalcaoAtual.totalDinheiroVendas)}</span></div>
                      <div className="flex justify-between text-sky-300"><span>Vendas Balcão (PIX/Cartão):</span><span>{formatarMoeda(caixaBalcaoAtual.totalPixVendas + caixaBalcaoAtual.totalCartaoVendas)}</span></div>
                      <div className="flex justify-between text-amber-300"><span>Fiado Recebido Total:</span><span>{formatarMoeda(caixaBalcaoAtual.totalFiadoRecebido)}</span></div>
                      <div className="flex justify-between"><span>Suprimentos / Sangrias:</span><span>+{formatarMoeda(caixaBalcaoAtual.totalSuprimentos)} / -{formatarMoeda(caixaBalcaoAtual.totalSangrias)}</span></div>
                      <div className="flex justify-between pt-1.5 border-t border-slate-700 font-black text-xs text-emerald-400">
                        <span>Esperado em Dinheiro:</span>
                        <span>{formatarMoeda(caixaBalcaoAtual.saldoEsperadoDinheiro)}</span>
                      </div>
                      {saldoContadoBalcao.trim() !== '' && (
                        <div className="flex justify-between font-black text-xs pt-1">
                          <span>Diferença:</span>
                          <span className={Number(saldoContadoBalcao) - caixaBalcaoAtual.saldoEsperadoDinheiro === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                            {formatarMoeda(Number(saldoContadoBalcao) - caixaBalcaoAtual.saldoEsperadoDinheiro)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {revelarBalcao &&
                    saldoContadoBalcao.trim() !== '' &&
                    Math.abs(Number(saldoContadoBalcao) - caixaBalcaoAtual.saldoEsperadoDinheiro) > 0.009 && (
                      <div>
                        <label className="block font-bold text-rose-700 mb-1">
                          Justificativa da Divergência (Obrigatória) *
                        </label>
                        <input
                          type="text"
                          required
                          value={justificativaBalcao}
                          onChange={(e) => setJustificativaBalcao(e.target.value)}
                          placeholder="Explique a sobra ou falta na gaveta..."
                          className="w-full p-2 rounded-xl border border-rose-300 bg-rose-50"
                        />
                      </div>
                    )}

                  <button
                    type="submit"
                    disabled={salvandoBalcao || saldoContadoBalcao.trim() === ''}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black disabled:opacity-40 cursor-pointer"
                  >
                    {salvandoBalcao ? 'Fechando...' : revelarBalcao ? 'Confirmar Fechamento do Balcão' : 'Conferir & Fechar Caixa'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {aba === 'historico' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-3 border-b border-slate-100 dark:border-slate-800 font-black text-xs text-slate-800 dark:text-slate-100">
            Histórico de Caixas de Balcão ({historicoCaixaBalcao.length})
          </div>
          <DataTable
            rows={historicoCaixaBalcao}
            rowKey={(cx) => cx.id}
            exportFilename="historico-caixa-balcao"
            emptyMessage="Nenhum caixa de balcão registrado ainda."
            className="border-0 rounded-none shadow-none"
            columns={[
              {
                key: 'abertura',
                label: 'Abertura',
                type: 'date',
                getter: (cx) => cx.abertoEm,
                tdClassName: 'font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap',
                render: (cx) => formatarDataHora(cx.abertoEm),
              },
              {
                key: 'operador',
                label: 'Operador',
                getter: (cx) => cx.operadorNome,
                tdClassName: 'font-bold text-slate-900 dark:text-slate-100',
                render: (cx) => cx.operadorNome,
              },
              {
                key: 'status',
                label: 'Status',
                getter: (cx) => cx.status,
                render: (cx) => (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${cx.status === 'ABERTO' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
                    {cx.status}
                  </span>
                ),
              },
              {
                key: 'esperado',
                label: 'Esperado Din.',
                type: 'currency',
                align: 'right',
                getter: (cx) => Number(cx.saldoEsperadoDinheiro) || 0,
                tdClassName: 'font-mono whitespace-nowrap',
                render: (cx) => formatarMoeda(cx.saldoEsperadoDinheiro),
              },
              {
                key: 'contado',
                label: 'Contado',
                type: 'currency',
                align: 'right',
                getter: (cx) => (cx.saldoInformadoDinheiro != null ? Number(cx.saldoInformadoDinheiro) : null),
                tdClassName: 'font-mono font-bold whitespace-nowrap',
                render: (cx) => (cx.saldoInformadoDinheiro != null ? formatarMoeda(cx.saldoInformadoDinheiro) : '--'),
              },
              {
                key: 'diferenca',
                label: 'Diferença',
                type: 'currency',
                align: 'right',
                getter: (cx) => (cx.diferencaDinheiro != null ? Number(cx.diferencaDinheiro) : null),
                tdClassName: 'font-mono font-bold whitespace-nowrap',
                render: (cx) => (cx.diferencaDinheiro != null ? formatarMoeda(cx.diferencaDinheiro) : '--'),
              },
              {
                key: 'justificativa',
                label: 'Justificativa',
                getter: (cx) => cx.justificativaDivergencia || '',
                tdClassName: 'text-slate-500 dark:text-slate-400 italic',
                render: (cx) => cx.justificativaDivergencia || '-',
              },
            ] as DataTableColumn<CaixaBalcao>[]}
          />
        </div>
      )}
    </div>
  );
};
