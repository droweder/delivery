import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  DollarSign,
  History,
  Lock,
  PlayCircle,
  Store,
} from 'lucide-react';
import { CaixaBalcao } from '../types';
import { formatarDataHora, formatarMoeda } from '../lib/thermalPrinter';
import { useFeedback } from './FeedbackSystem';

interface Props {
  onAtualizado?: () => void;
}

export const CaixaBalcaoPanel: React.FC<Props> = ({ onAtualizado }) => {
  const { toast, priorityAlert } = useFeedback();
  const [caixaAtivo, setCaixaAtivo] = useState<CaixaBalcao | null>(null);
  const [historico, setHistorico] = useState<CaixaBalcao[]>([]);
  const [carregando, setCarregando] = useState(true);

  const [saldoInicialInput, setSaldoInicialInput] = useState('100.00');
  const [obsAbertura, setObsAbertura] = useState('');
  const [abrindo, setAbrindo] = useState(false);

  const [tipoMov, setTipoMov] = useState<'SUPRIMENTO' | 'SANGRIA'>('SANGRIA');
  const [valorMov, setValorMov] = useState('');
  const [motivoMov, setMotivoMov] = useState('');
  const [movimentando, setMovimentando] = useState(false);

  const [saldoInformadoDinheiro, setSaldoInformadoDinheiro] = useState('');
  const [totalPixInformado, setTotalPixInformado] = useState('');
  const [totalCartaoDebitoInformado, setTotalCartaoDebitoInformado] = useState('');
  const [totalCartaoCreditoInformado, setTotalCartaoCreditoInformado] = useState('');
  const [totalFiadoInformado, setTotalFiadoInformado] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [fechando, setFechando] = useState(false);

  const carregar = async () => {
    setCarregando(true);
    try {
      const [resAtivo, resHist] = await Promise.all([
        fetch('/api/caixa-balcao/ativo'),
        fetch('/api/caixa-balcao/historico'),
      ]);
      if (resAtivo.ok) {
        const ativo: CaixaBalcao | null = await resAtivo.json();
        setCaixaAtivo(ativo);
        if (ativo) {
          setSaldoInformadoDinheiro((ativo.saldoEsperadoDinheiro ?? 0).toFixed(2));
          setTotalPixInformado((ativo.totalPixVendas ?? 0).toFixed(2));
          setTotalCartaoDebitoInformado((ativo.totalCartaoDebitoVendas ?? 0).toFixed(2));
          setTotalCartaoCreditoInformado((ativo.totalCartaoCreditoVendas ?? 0).toFixed(2));
          setTotalFiadoInformado((ativo.totalFiadoRecebido ?? 0).toFixed(2));
        }
      }
      if (resHist.ok) {
        const hist = await resHist.json();
        setHistorico(Array.isArray(hist) ? hist : []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregar();
  }, []);

  const handleAbrirCaixa = async (e: React.FormEvent) => {
    e.preventDefault();
    setAbrindo(true);
    try {
      const res = await fetch('/api/caixa-balcao/abrir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          saldoInicial: Number(saldoInicialInput.replace(',', '.')) || 0,
          observacoes: obsAbertura.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível abrir o caixa.');
      toast.sucesso('Caixa do balcão aberto com sucesso!');
      setObsAbertura('');
      await carregar();
      onAtualizado?.();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao abrir caixa.');
    } finally {
      setAbrindo(false);
    }
  };

  const handleMovimentar = async (e: React.FormEvent) => {
    e.preventDefault();
    const valor = Number(valorMov.replace(',', '.'));
    if (!Number.isFinite(valor) || valor <= 0) {
      toast.aviso('Informe um valor maior que zero.');
      return;
    }
    setMovimentando(true);
    try {
      const res = await fetch('/api/caixa-balcao/movimentar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: tipoMov, valor, motivo: motivoMov.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro na movimentação.');
      toast.sucesso(`${tipoMov === 'SANGRIA' ? 'Sangria' : 'Suprimento'} de ${formatarMoeda(valor)} registrado!`);
      setValorMov('');
      setMotivoMov('');
      await carregar();
      onAtualizado?.();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao movimentar caixa.');
    } finally {
      setMovimentando(false);
    }
  };

  const diferencaDinheiroPreview = caixaAtivo
    ? (Number(saldoInformadoDinheiro.replace(',', '.')) || 0) - caixaAtivo.saldoEsperadoDinheiro
    : 0;
  const diferencaPixPreview = caixaAtivo
    ? (Number(totalPixInformado.replace(',', '.')) || 0) - caixaAtivo.totalPixVendas
    : 0;
  const diferencaDebPreview = caixaAtivo
    ? (Number(totalCartaoDebitoInformado.replace(',', '.')) || 0) - caixaAtivo.totalCartaoDebitoVendas
    : 0;
  const diferencaCredPreview = caixaAtivo
    ? (Number(totalCartaoCreditoInformado.replace(',', '.')) || 0) - caixaAtivo.totalCartaoCreditoVendas
    : 0;
  const diferencaTotalPreview =
    diferencaDinheiroPreview + diferencaPixPreview + diferencaDebPreview + diferencaCredPreview;

  const handleFecharCaixa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caixaAtivo) return;
    if (Math.abs(diferencaTotalPreview) > 0.05 && !justificativa.trim()) {
      toast.aviso('Informe uma justificativa para a divergência apurada no fechamento.');
      return;
    }
    setFechando(true);
    try {
      const res = await fetch('/api/caixa-balcao/fechar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          saldoInformadoDinheiro: Number(saldoInformadoDinheiro.replace(',', '.')) || 0,
          totalPixInformado: Number(totalPixInformado.replace(',', '.')) || 0,
          totalCartaoDebitoInformado: Number(totalCartaoDebitoInformado.replace(',', '.')) || 0,
          totalCartaoCreditoInformado: Number(totalCartaoCreditoInformado.replace(',', '.')) || 0,
          totalFiadoInformado: Number(totalFiadoInformado.replace(',', '.')) || 0,
          justificativaDivergencia: justificativa.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao fechar caixa.');
      toast.sucesso('Caixa do balcão fechado e conciliado!');
      setJustificativa('');
      await carregar();
      onAtualizado?.();
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Fechar Caixa do Balcão',
        mensagem: err.message || 'Erro inesperado.',
        nivel: 'critico',
      });
    } finally {
      setFechando(false);
    }
  };

  if (carregando) {
    return (
      <div className="p-8 text-center text-xs font-semibold text-slate-500">
        Carregando Caixa do Balcão...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!caixaAtivo ? (
        <form
          onSubmit={handleAbrirCaixa}
          className="bg-[#eaecf0] p-5 rounded-2xl border border-slate-200 max-w-lg mx-auto space-y-3 text-xs shadow-xs"
        >
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-blue-100 text-blue-700">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Abrir Caixa do Balcão (PDV)</h3>
              <p className="text-[11px] text-slate-500">
                Registra vendas presenciais, recebimentos de fiado no balcão, sangrias e suprimentos.
              </p>
            </div>
          </div>

          <label className="block font-bold text-slate-700">
            Fundo de Troco Inicial (R$) *
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={saldoInicialInput}
              onChange={(e) => setSaldoInicialInput(e.target.value)}
              className="mt-1 w-full p-2.5 rounded-xl border border-slate-300 bg-white font-black text-sm text-slate-900"
            />
          </label>
          <label className="block font-bold text-slate-700">
            Observações de Abertura
            <input
              type="text"
              value={obsAbertura}
              onChange={(e) => setObsAbertura(e.target.value)}
              placeholder="Ex: Turno Manhã - Gaveta 01"
              className="mt-1 w-full p-2.5 rounded-xl border border-slate-300 bg-white text-slate-900"
            />
          </label>

          <button
            type="submit"
            disabled={abrindo}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <PlayCircle className="w-4 h-4" />
            <span>{abrindo ? 'Abrindo...' : 'Abrir Caixa do Balcão'}</span>
          </button>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-3">
            <div className="bg-[#eaecf0] p-4 rounded-2xl border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black text-[10px]">
                    CAIXA ABERTO
                  </span>
                  <h3 className="text-sm font-black text-slate-900 mt-1">
                    Operador: {caixaAtivo.operadorNome}
                  </h3>
                  <p className="text-[11px] text-slate-500">Aberto em {formatarDataHora(caixaAtivo.abertoEm)}</p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase text-slate-500">Esperado em Gaveta</span>
                  <div className="text-lg font-black text-emerald-700 font-mono">
                    {formatarMoeda(caixaAtivo.saldoEsperadoDinheiro)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-bold">Troco Inicial</span>
                  <div className="font-mono font-black text-slate-900">{formatarMoeda(caixaAtivo.saldoInicial)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-bold">Vendas Dinheiro</span>
                  <div className="font-mono font-black text-emerald-700">{formatarMoeda(caixaAtivo.totalDinheiroVendas)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-bold">PIX</span>
                  <div className="font-mono font-black text-teal-700">{formatarMoeda(caixaAtivo.totalPixVendas)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-bold">Cartão (Déb + Créd)</span>
                  <div className="font-mono font-black text-blue-700">{formatarMoeda(caixaAtivo.totalCartaoVendas)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-bold">Suprimentos (+)</span>
                  <div className="font-mono font-black text-emerald-600">{formatarMoeda(caixaAtivo.totalSuprimentos)}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-bold">Sangrias (-)</span>
                  <div className="font-mono font-black text-rose-600">{formatarMoeda(caixaAtivo.totalSangrias)}</div>
                </div>
              </div>

              <form onSubmit={handleMovimentar} className="pt-2 border-t border-slate-200 space-y-2">
                <h4 className="font-black text-slate-800">Registrar Suprimento / Sangria</h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={tipoMov}
                    onChange={(e) => setTipoMov(e.target.value as 'SUPRIMENTO' | 'SANGRIA')}
                    className="p-2 rounded-xl border border-slate-300 bg-white font-bold"
                  >
                    <option value="SANGRIA">Sangria (-)</option>
                    <option value="SUPRIMENTO">Suprimento (+)</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="Valor R$"
                    value={valorMov}
                    onChange={(e) => setValorMov(e.target.value)}
                    className="p-2 rounded-xl border border-slate-300 bg-white font-black"
                  />
                  <input
                    type="text"
                    placeholder="Motivo (ex: Pagamento frete / Troco)"
                    value={motivoMov}
                    onChange={(e) => setMotivoMov(e.target.value)}
                    className="sm:col-span-2 p-2 rounded-xl border border-slate-300 bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={movimentando}
                  className={`px-3 py-2 rounded-xl font-black text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    tipoMov === 'SANGRIA' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {tipoMov === 'SANGRIA' ? <ArrowDownCircle className="w-4 h-4" /> : <ArrowUpCircle className="w-4 h-4" />}
                  <span>{movimentando ? 'Gravando...' : `Lançar ${tipoMov === 'SANGRIA' ? 'Sangria' : 'Suprimento'}`}</span>
                </button>
              </form>

              {caixaAtivo.movimentacoes.length > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-1 max-h-40 overflow-y-auto">
                  {caixaAtivo.movimentacoes.map((m) => (
                    <div key={m.id} className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white border border-slate-200">
                      <span>
                        <strong className={m.tipo === 'SANGRIA' ? 'text-rose-600' : 'text-emerald-700'}>
                          {m.tipo}
                        </strong>{' '}
                        • {m.motivo} ({m.usuarioNome})
                      </span>
                      <span className="font-mono font-black">
                        {m.tipo === 'SANGRIA' ? '-' : '+'} {formatarMoeda(m.valor)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleFecharCaixa} className="lg:col-span-5 bg-[#eaecf0] p-4 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <Lock className="w-4 h-4 text-slate-800" />
              <h4 className="font-black text-slate-900 text-sm">Conferência & Fechamento</h4>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="font-bold text-slate-700">
                Dinheiro na Gaveta (R$)
                <input
                  type="number"
                  step="0.01"
                  value={saldoInformadoDinheiro}
                  onChange={(e) => setSaldoInformadoDinheiro(e.target.value)}
                  className="mt-1 w-full p-2 rounded-xl border border-slate-300 bg-white font-black"
                />
              </label>
              <label className="font-bold text-slate-700">
                PIX Recebido (R$)
                <input
                  type="number"
                  step="0.01"
                  value={totalPixInformado}
                  onChange={(e) => setTotalPixInformado(e.target.value)}
                  className="mt-1 w-full p-2 rounded-xl border border-slate-300 bg-white font-black"
                />
              </label>
              <label className="font-bold text-slate-700">
                Cartão Débito (R$)
                <input
                  type="number"
                  step="0.01"
                  value={totalCartaoDebitoInformado}
                  onChange={(e) => setTotalCartaoDebitoInformado(e.target.value)}
                  className="mt-1 w-full p-2 rounded-xl border border-slate-300 bg-white font-black"
                />
              </label>
              <label className="font-bold text-slate-700">
                Cartão Crédito (R$)
                <input
                  type="number"
                  step="0.01"
                  value={totalCartaoCreditoInformado}
                  onChange={(e) => setTotalCartaoCreditoInformado(e.target.value)}
                  className="mt-1 w-full p-2 rounded-xl border border-slate-300 bg-white font-black"
                />
              </label>
            </div>

            <div
              className={`p-2.5 rounded-xl border flex items-center justify-between font-bold ${
                Math.abs(diferencaTotalPreview) <= 0.05
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span className="flex items-center gap-1">
                {Math.abs(diferencaTotalPreview) <= 0.05 ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                Diferença Total:
              </span>
              <span className="font-mono font-black">{formatarMoeda(diferencaTotalPreview)}</span>
            </div>

            <label className="block font-bold text-slate-700">
              Justificativa / Observações
              <textarea
                rows={2}
                value={justificativa}
                onChange={(e) => setJustificativa(e.target.value)}
                placeholder="Obrigatória caso haja diferença de caixa..."
                className="mt-1 w-full p-2 rounded-xl border border-slate-300 bg-white"
              />
            </label>

            <button
              type="submit"
              disabled={fechando}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <DollarSign className="w-4 h-4" />
              <span>{fechando ? 'Fechando...' : 'Encerrar Caixa do Balcão'}</span>
            </button>
          </form>
        </div>
      )}

      {historico.filter((h) => h.status === 'FECHADO').length > 0 && (
        <div className="bg-[#eaecf0] p-4 rounded-2xl border border-slate-200 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-black text-slate-900">
            <History className="w-4 h-4 text-slate-600" />
            <span>Histórico de Caixas do Balcão Fechados</span>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                  <th className="py-2 px-3">Abertura / Fechamento</th>
                  <th className="py-2 px-3">Operador</th>
                  <th className="py-2 px-3 text-right">Esp. Dinheiro</th>
                  <th className="py-2 px-3 text-right">Inf. Dinheiro</th>
                  <th className="py-2 px-3 text-right">Diferença Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historico
                  .filter((h) => h.status === 'FECHADO')
                  .map((h) => (
                    <tr key={h.id}>
                      <td className="py-2 px-3 font-mono text-[11px]">
                        {formatarDataHora(h.abertoEm)} → {h.fechadoEm ? formatarDataHora(h.fechadoEm) : ''}
                      </td>
                      <td className="py-2 px-3 font-bold">{h.operadorNome}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatarMoeda(h.saldoEsperadoDinheiro)}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatarMoeda(h.saldoInformadoDinheiro || 0)}</td>
                      <td className={`py-2 px-3 text-right font-mono font-black ${(h.diferencaTotal || 0) === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {formatarMoeda(h.diferencaTotal || 0)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
