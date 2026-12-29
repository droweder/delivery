import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Factory,
  ChefHat,
  Flame,
  CheckCircle2,
  Clock,
  Plus,
  Search,
  AlertCircle,
  AlertTriangle,
  Calendar,
  User,
  ShoppingBag,
  Package,
  Layers,
  Trash2,
  X,
  RefreshCw,
  Link2,
} from 'lucide-react';
import {
  OrdemProducao,
  StatusOrdemProducao,
  TipoOrigemOP,
  Produto,
  Cliente,
  Pedido,
  Usuario,
  ItemEstruturaProduto,
  Role,
} from '../types';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { useFeedback } from './FeedbackSystem';
import { useModules } from '../contexts/TenantContext';
import { regrasOperacaoDaEmpresa } from '../lib/operacaoRegras';
import { rotuloComCodigo, rotuloProduto } from '../lib/produto';
import { fatorUnidadeInsumo, calcularConsumoMedioDiarioProduto, calcularQtdOpAutomatica } from '../lib/producao';

interface Props {
  produtos: Produto[];
  clientes: Cliente[];
  usuarioLogado?: Usuario | null;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onProducaoAtualizada?: () => void;
  onEstoqueAtualizado?: () => void;
}

export const OrdensProducaoModulo: React.FC<Props> = ({
  produtos,
  clientes,
  activeTab = 'producao',
  setActiveTab = (_tab?: MainTab) => {},
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onProducaoAtualizada,
  onEstoqueAtualizado,
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const { empresa } = useModules();
  const regrasOp = useMemo(() => regrasOperacaoDaEmpresa(empresa), [empresa]);
  const [ordens, setOrdens] = useState<OrdemProducao[]>([]);
  const [pedidosLista, setPedidosLista] = useState<Pedido[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);

  // Filtros
  const [filtroStatus, setFiltroStatus] = useState<string>('TODAS');
  const [filtroOrigem, setFiltroOrigem] = useState<string>('TODAS');
  const [busca, setBusca] = useState('');

  // Modal Nova OP
  const [modalNovaOpAberto, setModalNovaOpAberto] = useState(false);
  const [abaNovaOp, setAbaNovaOp] = useState<'lote' | 'destino'>('lote');
  const [produtoSelecionadoId, setProdutoSelecionadoId] = useState('');

  const sugestaoConsumoOp = useMemo(() => {
    if (!produtoSelecionadoId) return null;
    const prod = produtos.find((p) => p.id === produtoSelecionadoId);
    if (!prod) return null;
    const estoqueAtual = Number(prod.estoqueCheio ?? prod.estoqueAtual ?? 0);
    const consumoMedio = calcularConsumoMedioDiarioProduto(
      pedidosLista,
      prod.id,
      regrasOp.diasHistoricoConsumoOp
    );
    const loteMinimoProduto =
      prod.loteMinimoProducao && prod.loteMinimoProducao > 0
        ? prod.loteMinimoProducao
        : regrasOp.loteMinimoOpAutomatica;
    const alvo = Math.ceil(consumoMedio * regrasOp.diasCoberturaConsumoOp);
    const sugerida = Math.max(
      loteMinimoProduto,
      calcularQtdOpAutomatica({
        modo: 'CONSUMO_MEDIO',
        quantidadeVendida: 0,
        estoqueAntesVenda: estoqueAtual,
        loteMinimo: loteMinimoProduto,
        consumoMedioDiario: consumoMedio,
        diasCobertura: regrasOp.diasCoberturaConsumoOp,
      }) || Math.max(0, alvo - estoqueAtual)
    );
    return { estoqueAtual, consumoMedio, sugerida };
  }, [produtoSelecionadoId, produtos, pedidosLista, regrasOp]);
  const [quantidadePlanejada, setQuantidadePlanejada] = useState<number>(1);
  const [unidadeMedida, setUnidadeMedida] = useState('UN');
  const [atualizandoOpId, setAtualizandoOpId] = useState<string | null>(null);
  const atualizandoRef = useRef(false);
  const [tipoOrigem, setTipoOrigem] = useState<TipoOrigemOP>('SOB_ENCOMENDA');
  const [pedidoSelecionadoId, setPedidoSelecionadoId] = useState('');
  const [clienteSelecionadoId, setClienteSelecionadoId] = useState('');
  const [dataPrevisao, setDataPrevisao] = useState('');
  const [horaPrevisao, setHoraPrevisao] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [roleSelecionadoId, setRoleSelecionadoId] = useState('');
  const [rolesDisponiveis, setRolesDisponiveis] = useState<Role[]>([]);
  const [estruturaProduto, setEstruturaProduto] = useState<ItemEstruturaProduto[]>([]);
  const [idsComComposicao, setIdsComComposicao] = useState<string[]>([]);
  const [carregandoEstrutura, setCarregandoEstrutura] = useState(false);
  const [salvandoOp, setSalvandoOp] = useState(false);
  const [processandoOpId, setProcessandoOpId] = useState<string | null>(null);
  const [erroModalOp, setErroModalOp] = useState<string | null>(null);

  // Modal Concluir OP (perda / sobra real)
  const [opParaConcluir, setOpParaConcluir] = useState<OrdemProducao | null>(null);
  const [qtdProduzidaInput, setQtdProduzidaInput] = useState<string>('');
  const [concluindoOp, setConcluindoOp] = useState(false);

  const carregarOrdens = async () => {
    setCarregando(true);
    setErro(null);
    try {
      const res = await fetch('/api/producao/ordens');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Falha ao carregar ordens de produção');
      }
      const data = await res.json();
      setOrdens(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErro(err.message || 'Erro ao carregar dados');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarOrdens();
    fetch('/api/roles')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setRolesDisponiveis(Array.isArray(data) ? data.filter((r: Role) => r.isActive) : []))
      .catch(() => {});
    fetch('/api/pedidos')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setPedidosLista(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!modalNovaOpAberto) return;
    fetch('/api/producao/produtos-com-composicao')
      .then((r) => (r.ok ? r.json() : { ids: [] }))
      .then((data) => setIdsComComposicao(Array.isArray(data?.ids) ? data.ids : []))
      .catch(() => setIdsComComposicao([]));
  }, [modalNovaOpAberto]);

  useEffect(() => {
    if (!produtoSelecionadoId) {
      setEstruturaProduto([]);
      return;
    }
    const prod = produtos.find((p) => p.id === produtoSelecionadoId);
    if (prod?.unidadeMedida) {
      setUnidadeMedida(prod.unidadeMedida);
    }
    if (prod?.roleIdProducaoPadrao) {
      setRoleSelecionadoId(prod.roleIdProducaoPadrao);
    }
    if (prod?.instrucoesProducao) {
      setObservacoes((prev) => prev || prod.instrucoesProducao || '');
    }
    if (prod?.loteMinimoProducao && prod.loteMinimoProducao > 0) {
      setQuantidadePlanejada(prod.loteMinimoProducao);
    }

    const buscarEstrutura = async () => {
      setCarregandoEstrutura(true);
      try {
        const res = await fetch(`/api/produtos/${produtoSelecionadoId}/estrutura`);
        if (res.ok) {
          const data = await res.json();
          setEstruturaProduto(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Erro ao buscar estrutura do produto:', err);
      } finally {
        setCarregandoEstrutura(false);
      }
    };

    buscarEstrutura();
  }, [produtoSelecionadoId, produtos]);

  // Reservas totais de insumos em OPs abertas (não concluídas/não canceladas e ainda não baixadas)
  const reservaPorInsumoId = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const op of ordens) {
      if (op.status === 'CONCLUIDA' || op.status === 'CANCELADA') continue;
      for (const ins of op.insumos || []) {
        if (ins.baixado) continue;
        const prodIns = produtos.find((p) => p.id === ins.insumoId);
        const fator = fatorUnidadeInsumo(ins.unidadeMedida, prodIns?.unidadeMedida);
        const qtdNaUnidadeEstoque = (Number(ins.quantidadeNecessaria) || 0) * fator;
        mapa.set(ins.insumoId, (mapa.get(ins.insumoId) || 0) + qtdNaUnidadeEstoque);
      }
    }
    return mapa;
  }, [ordens, produtos]);

  const avaliarMrpOp = (op: OrdemProducao) => {
    const faltantes: Array<{ nome: string; necessario: number; disponivel: number; unidade: string }> = [];
    for (const ins of op.insumos || []) {
      const prodIns = produtos.find((p) => p.id === ins.insumoId);
      const estoqueFisico = Number(prodIns?.estoqueCheio ?? prodIns?.estoqueAtual ?? 0);
      const reservadoTotal = reservaPorInsumoId.get(ins.insumoId) || 0;
      const fator = fatorUnidadeInsumo(ins.unidadeMedida, prodIns?.unidadeMedida);
      const necNaUnidadeEstoque = (Number(ins.quantidadeNecessaria) || 0) * fator;
      const reservadoOutras = Math.max(0, reservadoTotal - (ins.baixado ? 0 : necNaUnidadeEstoque));
      const disponivelParaEstaOp = Math.max(0, estoqueFisico - reservadoOutras);
      if (disponivelParaEstaOp + 0.0001 < necNaUnidadeEstoque) {
        faltantes.push({
          nome: ins.insumoNome,
          necessario: Number(necNaUnidadeEstoque.toFixed(3)),
          disponivel: Number(disponivelParaEstaOp.toFixed(3)),
          unidade: prodIns?.unidadeMedida || ins.unidadeMedida,
        });
      }
    }
    return {
      insuficiente: faltantes.length > 0,
      faltantes,
    };
  };

  const abrirNovaOp = () => {
    setProdutoSelecionadoId('');
    setQuantidadePlanejada(1);
    setUnidadeMedida('UN');
    setTipoOrigem('SOB_ENCOMENDA');
    setPedidoSelecionadoId('');
    setClienteSelecionadoId('');
    setDataPrevisao('');
    setHoraPrevisao('');
    setObservacoes('');
    setRoleSelecionadoId('');
    setEstruturaProduto([]);
    setAbaNovaOp('lote');
    setErroModalOp(null);
    setModalNovaOpAberto(true);
  };

  const handleAvancarStatus = async (
    op: OrdemProducao,
    novoStatus: StatusOrdemProducao,
    quantidadeProduzida?: number
  ): Promise<boolean> => {
    if (atualizandoRef.current) return false;
    atualizandoRef.current = true;
    if (op.status === 'PLANEJADA' && novoStatus === 'EM_PREPARO') {
      const mrp = avaliarMrpOp(op);
      if (mrp.insuficiente) {
        const resumoFalta = mrp.faltantes
          .map((f) => `• ${f.nome}: disp. ${f.disponivel} ${f.unidade} / nec. ${f.necessario} ${f.unidade}`)
          .join('\n');
        if (regrasOp.permitirIniciarOpSemInsumo === 'BLOQUEAR') {
          await priorityAlert({
            titulo: 'Início Bloqueado por Falta de Insumo',
            mensagem: `A regra da empresa bloqueia iniciar OP com insumos insuficientes:\n\n${resumoFalta}`,
            nivel: 'critico',
          });
          atualizandoRef.current = false;
          return false;
        }
        const ok = await confirmDialog({
          titulo: 'Insuficiência de Insumos (MRP)',
          mensagem: `Há falta ou reserva concorrente para os insumos desta OP:\n\n${resumoFalta}\n\nDeseja iniciar o preparo mesmo assim?`,
          textoConfirmar: 'Iniciar Mesmo Assim',
          variante: 'aviso',
        });
        if (!ok) {
          atualizandoRef.current = false;
          return false;
        }
      }
    }

    setAtualizandoOpId(op.id);
    try {
      const res = await fetch(`/api/producao/ordens/${op.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: novoStatus,
          ...(quantidadeProduzida !== undefined ? { quantidadeProduzida } : {}),
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.erro || 'Falha ao atualizar status da OP');
      }

      setSucesso(
        novoStatus === 'CONCLUIDA'
          ? `OP ${op.numeroOp} concluída (${quantidadeProduzida ?? op.quantidadePlanejada} ${op.unidadeMedida})! Insumos baixados e estoque atualizado.`
          : `OP ${op.numeroOp} atualizada para ${novoStatus}.`
      );
      setTimeout(() => setSucesso(null), 4000);

      await carregarOrdens();
      if (onProducaoAtualizada) onProducaoAtualizada();
      if (onEstoqueAtualizado) onEstoqueAtualizado();
      return true;
    } catch (err: any) {
      const mensagem = err.message || 'Erro ao atualizar status';
      setErro(mensagem);
      toast.erro(mensagem);
      setTimeout(() => setErro(null), 5000);
      return false;
    } finally {
      atualizandoRef.current = false;
      setAtualizandoOpId(null);
    }
  };

  const handleConfirmarConclusao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opParaConcluir) return;
    const qtdReal = Number(qtdProduzidaInput);
    if (!Number.isFinite(qtdReal) || qtdReal <= 0) {
      toast.aviso('Informe a quantidade real produzida maior que zero.');
      return;
    }
    setConcluindoOp(true);
    try {
      const ok = await handleAvancarStatus(opParaConcluir, 'CONCLUIDA', qtdReal);
      if (!ok) return;
      setOpParaConcluir(null);
      setQtdProduzidaInput('');
    } finally {
      setConcluindoOp(false);
    }
  };

  const handleExcluirOp = async (opId: string) => {
    if (processandoOpId === opId) return;
    const confirmado = await confirmDialog({
      titulo: 'Cancelar Ordem de Produção?',
      mensagem: 'Deseja realmente cancelar/excluir esta Ordem de Produção?',
      textoConfirmar: 'Sim, Cancelar OP',
      variante: 'perigo',
    });
    if (!confirmado) return;
    setProcessandoOpId(opId);
    try {
      const res = await fetch(`/api/producao/ordens/${opId}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || err.erro || 'Falha ao excluir OP');
      }
      setSucesso('Ordem de Produção cancelada com sucesso.');
      setTimeout(() => setSucesso(null), 3000);
      await carregarOrdens();
    } catch (err: any) {
      setErro(err.message || 'Erro ao excluir OP');
      setTimeout(() => setErro(null), 5000);
    } finally {
      setProcessandoOpId(null);
    }
  };

  const handleCriarOp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!produtoSelecionadoId || !idsComComposicao.includes(produtoSelecionadoId)) {
      toast.aviso('Selecione um produto que tenha composição.');
      return;
    }
    if (tipoOrigem === 'SOB_ENCOMENDA' && !clienteSelecionadoId) {
      setErroModalOp('Selecione o cliente para ordens sob encomenda.');
      return;
    }
    if (quantidadePlanejada <= 0) {
      toast.aviso('Informe uma quantidade válida.');
      return;
    }

    setSalvandoOp(true);
    setErroModalOp(null);
    try {
      let dataPrevisaoFormatada: string | undefined = undefined;
      if (dataPrevisao) {
        dataPrevisaoFormatada = horaPrevisao ? `${dataPrevisao}T${horaPrevisao}:00` : `${dataPrevisao}T12:00:00`;
      }

      const payload = {
        produtoId: produtoSelecionadoId,
        quantidadePlanejada: Number(quantidadePlanejada),
        unidadeMedida,
        tipoOrigem,
        pedidoId: tipoOrigem === 'SOB_ENCOMENDA' ? pedidoSelecionadoId || undefined : undefined,
        clienteId: tipoOrigem === 'SOB_ENCOMENDA' ? clienteSelecionadoId || undefined : undefined,
        dataPrevisaoEntrega: dataPrevisaoFormatada,
        roleId: roleSelecionadoId || undefined,
        observacoes: observacoes.trim() || undefined,
      };

      const res = await fetch('/api/producao/ordens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || errData.erro || 'Falha ao criar ordem de produção');
      }

      setSucesso('Ordem de Produção criada com sucesso!');
      setTimeout(() => setSucesso(null), 4000);

      setModalNovaOpAberto(false);
      setProdutoSelecionadoId('');
      setQuantidadePlanejada(1);
      setPedidoSelecionadoId('');
      setRoleSelecionadoId('');
      setClienteSelecionadoId('');
      setDataPrevisao('');
      setHoraPrevisao('');
      setObservacoes('');

      await carregarOrdens();
      if (onProducaoAtualizada) onProducaoAtualizada();
    } catch (err: any) {
      const mensagem = err.message || 'Erro ao criar ordem de produção';
      setErroModalOp(mensagem);
      toast.erro(mensagem);
    } finally {
      setSalvandoOp(false);
    }
  };

  const ordensFiltradas = ordens.filter((op) => {
    if (filtroStatus !== 'TODAS' && op.status !== filtroStatus) return false;
    if (filtroOrigem !== 'TODAS' && op.tipoOrigem !== filtroOrigem) return false;
    if (busca.trim()) {
      const q = busca.toLowerCase();
      const codigoProduto = produtos.find((p) => p.id === op.produtoId)?.codigo || '';
      const matchNumero = op.numeroOp.toLowerCase().includes(q);
      const matchProduto = op.produtoNome.toLowerCase().includes(q);
      const matchCodigo = codigoProduto.toLowerCase().includes(q);
      const matchCliente = op.clienteNome?.toLowerCase().includes(q);
      const pedidoVinculado = op.pedidoId ? pedidosLista.find((p) => p.id === op.pedidoId) : undefined;
      const matchPedido =
        op.pedidoId?.toLowerCase().includes(q) || (pedidoVinculado?.codigo || '').toLowerCase().includes(q);
      if (!matchNumero && !matchProduto && !matchCodigo && !matchCliente && !matchPedido) return false;
    }
    return true;
  });

  const totalPlanejadas = ordens.filter((o) => o.status === 'PLANEJADA').length;
  const totalPreparo = ordens.filter((o) => o.status === 'EM_PREPARO').length;
  const totalFritura = ordens.filter((o) => o.status === 'FRITURA').length;
  const totalConcluidas = ordens.filter((o) => o.status === 'CONCLUIDA').length;

  const tabsStatus: TabItem<string>[] = [
    { id: 'TODAS', label: 'Todas as OPs', badge: ordens.length },
    { id: 'PLANEJADA', label: '🕒 Planejadas', badge: totalPlanejadas },
    { id: 'EM_PREPARO', label: '🥣 Em Preparo', badge: totalPreparo },
    { id: 'FRITURA', label: '🔥 Em Finalização', badge: totalFritura },
    { id: 'CONCLUIDA', label: '✅ Concluídas', badge: totalConcluidas },
  ];

  const pedidosElegiveisEncomenda = pedidosLista.filter(
    (p) => p.status === 'PENDENTE' || p.status === 'DEVOLVIDO_CORRECAO'
  );

  return (
    <div className="space-y-4 animate-fade-in pb-12">
      <TopBarActions>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar OP, produto, pedido..."
              className="pl-8 pr-3 py-1 bg-slate-800/80 hover:bg-slate-800 focus:bg-slate-900 border border-slate-700/80 focus:border-amber-500 rounded-lg text-xs text-white placeholder-slate-400 focus:outline-none transition-all w-44 sm:w-56"
            />
          </div>

          <select
            value={filtroOrigem}
            onChange={(e) => setFiltroOrigem(e.target.value)}
            className="text-xs bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 text-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            <option value="TODAS">Todas Origens</option>
            <option value="SOB_ENCOMENDA">📦 Sob Encomenda</option>
            <option value="PARA_ESTOQUE">🏭 Para Estoque</option>
          </select>

          <button
            onClick={carregarOrdens}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-xl transition-colors border border-slate-700 cursor-pointer"
            title="Recarregar ordens"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={abrirNovaOp}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-all shadow-sm active:scale-95 shrink-0"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>Nova OP</span>
          </button>
        </div>
      </TopBarActions>

      <ModuloHeader
        titulo="Ordens de Produção"
        descricao="Ordens de produção, vínculo com encomendas, MRP simplificado e perda/sobra real"
        icone={Factory}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        pedidosPendentesCount={pedidosPendentesCount}
        pedidosEmRotaCount={pedidosEmRotaCount}
        pedidosEntreguesCount={pedidosEntreguesCount}
      />

      {erro && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{erro}</span>
          </div>
          <button onClick={() => setErro(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {sucesso && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{sucesso}</span>
          </div>
          <button onClick={() => setSucesso(null)} className="text-emerald-500 hover:text-emerald-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Planejadas</div>
            <div className="text-xl font-black text-slate-900">{totalPlanejadas}</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600">
            <ChefHat className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Em Preparo</div>
            <div className="text-xl font-black text-slate-900">{totalPreparo}</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-center text-orange-600">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Em Finalização</div>
            <div className="text-xl font-black text-slate-900">{totalFritura}</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Concluídas</div>
            <div className="text-xl font-black text-slate-900">{totalConcluidas}</div>
          </div>
        </div>
      </div>

      <TopBarTabs>
        <SegmentedTabs tabs={tabsStatus} activeTab={filtroStatus} onChange={setFiltroStatus} variant="topbar" size="sm" />
      </TopBarTabs>

      {carregando && ordens.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200">
          <RefreshCw className="w-8 h-8 animate-spin text-amber-500 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-600">Carregando ordens de produção...</p>
        </div>
      ) : ordensFiltradas.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 shadow-2xs space-y-3">
          <div className="w-14 h-14 bg-amber-50 rounded-2xl border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <ChefHat className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-800">Nenhuma Ordem de Produção Encontrada</h3>
          <button
            onClick={abrirNovaOp}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-all shadow-sm"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Criar Ordem de Produção</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ordensFiltradas.map((op) => {
            const isPlanejada = op.status === 'PLANEJADA';
            const isPreparo = op.status === 'EM_PREPARO';
            const isFritura = op.status === 'FRITURA';
            const isConcluida = op.status === 'CONCLUIDA';
            const isCancelada = op.status === 'CANCELADA';
            const mrpStatus = !isConcluida && !isCancelada ? avaliarMrpOp(op) : { insuficiente: false, faltantes: [] };
            const pedidoVinculado = op.pedidoId ? pedidosLista.find((p) => p.id === op.pedidoId) : undefined;
            const diferencaProducao = isConcluida ? Number(op.quantidadeProduzida || 0) - Number(op.quantidadePlanejada || 0) : 0;

            return (
              <div
                key={op.id}
                className={`bg-white rounded-2xl border transition-all flex flex-col justify-between overflow-hidden shadow-2xs hover:shadow-md ${
                  mrpStatus.insuficiente
                    ? 'border-rose-300 ring-1 ring-rose-300/60'
                    : isFritura
                    ? 'border-orange-300 ring-2 ring-orange-400/30'
                    : isPreparo
                    ? 'border-sky-300 ring-1 ring-sky-300/30'
                    : isConcluida
                    ? 'border-emerald-200 bg-emerald-50/10'
                    : 'border-slate-200'
                }`}
              >
                <div className="p-4 border-b border-slate-100 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-black px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                      {op.numeroOp.startsWith('#') ? op.numeroOp : `OP #${op.numeroOp}`}
                    </span>

                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                        isPlanejada
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : isPreparo
                          ? 'bg-sky-50 text-sky-700 border-sky-200'
                          : isFritura
                          ? 'bg-orange-50 text-orange-700 border-orange-200'
                          : isConcluida
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {isPlanejada && '🕒 Planejada'}
                      {isPreparo && '🥣 Em Preparo'}
                      {isFritura && '🔥 Finalizando'}
                      {isConcluida && '✅ Concluída'}
                      {isCancelada && '❌ Cancelada'}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{rotuloComCodigo(produtos.find((p) => p.id === op.produtoId)?.codigo, op.produtoNome)}</span>
                    </h4>
                    <div className="text-xs font-bold text-slate-600 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>
                        Planejado: <span className="text-slate-900 font-extrabold">{op.quantidadePlanejada} {op.unidadeMedida}</span>
                      </span>
                      {isConcluida && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                            diferencaProducao === 0
                              ? 'bg-emerald-100 text-emerald-800'
                              : diferencaProducao > 0
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          Real: {op.quantidadeProduzida} ({diferencaProducao > 0 ? `+${diferencaProducao} sobra` : diferencaProducao < 0 ? `${diferencaProducao} perda` : 'exato'})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Vínculo Pedido SOB_ENCOMENDA */}
                  <div className="pt-1.5 border-t border-slate-100 text-[11px] space-y-1">
                    {op.tipoOrigem === 'SOB_ENCOMENDA' ? (
                      <div className="flex flex-col gap-1 text-blue-700 bg-blue-50/80 px-2 py-1.5 rounded-lg border border-blue-100 font-semibold">
                        <div className="flex items-center gap-1.5">
                          <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Cliente: <strong>{op.clienteNome || pedidoVinculado?.cliente?.nome || 'Sob encomenda'}</strong>
                          </span>
                        </div>
                        {op.pedidoId && (
                          <div className="flex items-center gap-1 text-[10px] text-indigo-800 font-mono">
                            <Link2 className="w-3 h-3 shrink-0" />
                            <span>
                              Pedido vinculado: <strong>{pedidoVinculado?.codigo || op.pedidoId}</strong>
                            </span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-slate-600 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100 font-medium">
                        <Factory className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                        <span>Produção para Estoque</span>
                      </div>
                    )}

                    <div className="flex items-center gap-1 text-slate-500 font-medium">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>Aberta em {new Date(op.criadoEm).toLocaleString('pt-BR')}</span>
                    </div>
                    {op.dataPrevisaoEntrega && (
                      <div className="flex items-center gap-1 text-slate-500 font-medium">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span>Previsão: {new Date(op.dataPrevisaoEntrega).toLocaleString('pt-BR')}</span>
                      </div>
                    )}
                    {(op.roleName || op.responsibleUserName || op.responsavelNome) && (
                      <div className="flex items-center gap-1 text-slate-600 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100 font-semibold">
                        <User className="w-3 h-3 text-blue-500 shrink-0" />
                        <span className="truncate">
                          {op.roleName ? `${op.roleName}: ` : 'Responsável: '}
                          <strong>{op.responsibleUserName || op.responsavelNome}</strong>
                        </span>
                      </div>
                    )}
                    {op.observacoes && (
                      <div className="text-[11px] italic text-slate-500 bg-amber-50/50 p-1.5 rounded border border-amber-100/60">
                        "{op.observacoes}"
                      </div>
                    )}
                  </div>
                </div>

                {/* MRP Simplificado & Insumos */}
                <div className="p-3 bg-slate-50/60 text-xs border-b border-slate-100 space-y-1.5">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                    <span>Insumos / MRP Simplificado:</span>
                    <span className="text-slate-400 font-normal">{op.insumos?.length || 0} item(ns)</span>
                  </div>

                  {mrpStatus.insuficiente && !isConcluida && !isCancelada && (
                    <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-bold flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                      <span>
                        Insumo insuficiente/reservado em outra OP ({mrpStatus.faltantes.map((f) => f.nome).join(', ')})
                      </span>
                    </div>
                  )}

                  {!isConcluida &&
                    !isCancelada &&
                    (op.insumos || []).some((ins) => !ins.baixado && Number(ins.quantidadeNecessaria) > 0) && (
                      <div className="px-2 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 text-[10px] font-bold">
                        Insumos comprometidos no estoque
                      </div>
                    )}

                  {op.insumos && op.insumos.length > 0 ? (
                    <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                      {op.insumos.map((insumo) => {
                        const prodIns = produtos.find((p) => p.id === insumo.insumoId);
                        const estDisp = Number(prodIns?.estoqueCheio ?? prodIns?.estoqueAtual ?? 0);
                        const reservTotal = reservaPorInsumoId.get(insumo.insumoId) || 0;
                        const fator = fatorUnidadeInsumo(insumo.unidadeMedida, prodIns?.unidadeMedida);
                        const necEst = (Number(insumo.quantidadeNecessaria) || 0) * fator;
                        const dispLiquido = Math.max(0, estDisp - Math.max(0, reservTotal - (insumo.baixado ? 0 : necEst)));
                        const falta = !isConcluida && !isCancelada && dispLiquido + 0.0001 < necEst;

                        return (
                          <div
                            key={insumo.id}
                            className={`flex items-center justify-between text-[11px] p-1.5 rounded border ${
                              falta ? 'bg-rose-50/70 border-rose-200' : 'bg-white border-slate-200/60'
                            }`}
                          >
                            <div className="truncate max-w-[140px]">
                              <span className="text-slate-800 font-medium block truncate" title={insumo.insumoNome}>
                                {rotuloComCodigo(prodIns?.codigo, insumo.insumoNome)}
                              </span>
                              {!isConcluida && (
                                <span className={`text-[9px] font-mono ${falta ? 'text-rose-700 font-bold' : 'text-slate-400'}`}>
                                  Disp. líq: {dispLiquido.toFixed(2)} {prodIns?.unidadeMedida || insumo.unidadeMedida}
                                </span>
                              )}
                            </div>
                            <span className="font-mono font-bold text-slate-900 shrink-0">
                              {insumo.quantidadeNecessaria} {insumo.unidadeMedida}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400 italic">
                      Nenhum insumo associado na Ficha Técnica.
                    </div>
                  )}
                </div>

                {/* Ações do Card */}
                <div className="p-3 bg-white flex items-center justify-between gap-2">
                  {!isConcluida && !isCancelada && (
                    <button
                      disabled={processandoOpId === op.id || atualizandoOpId === op.id}
                      onClick={() => handleExcluirOp(op.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-40"
                      title="Cancelar Ordem de Produção"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}

                  <div className="flex-1 flex justify-end gap-1.5">
                    {isPlanejada && (
                      <button
                        disabled={atualizandoOpId === op.id}
                        onClick={() => handleAvancarStatus(op, 'EM_PREPARO')}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-500 hover:bg-sky-600 text-white font-bold rounded-xl text-xs transition-all shadow-xs active:scale-95 disabled:opacity-50"
                      >
                        <ChefHat className="w-3.5 h-3.5" />
                        <span>Iniciar Preparo</span>
                      </button>
                    )}

                    {isPreparo && (
                      <button
                        disabled={atualizandoOpId === op.id}
                        onClick={() => handleAvancarStatus(op, 'FRITURA')}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl text-xs transition-all shadow-xs active:scale-95 disabled:opacity-50"
                      >
                        <Flame className="w-3.5 h-3.5" />
                        <span>Iniciar Finalização</span>
                      </button>
                    )}

                    {isFritura && (
                      <button
                        disabled={atualizandoOpId === op.id}
                        onClick={() => {
                          setOpParaConcluir(op);
                          setQtdProduzidaInput(String(op.quantidadePlanejada));
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition-all shadow-sm active:scale-95 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Concluir & Apontar Produção</span>
                      </button>
                    )}

                    {isConcluida && (
                      <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        Finalizado ({op.quantidadeProduzida} {op.unidadeMedida})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Concluir OP com Apontamento Real (Perda / Sobra) */}
      {opParaConcluir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-emerald-700 text-white">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5" />
                <div>
                  <h3 className="text-sm font-bold">Apontamento de Conclusão — {opParaConcluir.numeroOp}</h3>
                  <p className="text-[11px] text-emerald-100">
                    {rotuloComCodigo(produtos.find((p) => p.id === opParaConcluir.produtoId)?.codigo, opParaConcluir.produtoNome)}
                  </p>
                </div>
              </div>
              <button onClick={() => setOpParaConcluir(null)} className="text-emerald-100 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmarConclusao} className="p-4 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between">
                <span className="text-slate-600 font-semibold">Quantidade Planejada:</span>
                <strong className="font-mono text-slate-900">
                  {opParaConcluir.quantidadePlanejada} {opParaConcluir.unidadeMedida}
                </strong>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Quantidade Real Produzida ({opParaConcluir.unidadeMedida}) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={qtdProduzidaInput}
                  onChange={(e) => setQtdProduzidaInput(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-emerald-300 bg-white font-mono font-black text-base text-emerald-900"
                />
                {qtdProduzidaInput !== '' && Number.isFinite(Number(qtdProduzidaInput)) && (
                  <p className="mt-1 text-[11px] font-bold">
                    {Number(qtdProduzidaInput) === opParaConcluir.quantidadePlanejada ? (
                      <span className="text-emerald-700">✓ Produção exata conforme planejado.</span>
                    ) : Number(qtdProduzidaInput) > opParaConcluir.quantidadePlanejada ? (
                      <span className="text-blue-700">
                        ▲ Sobra de +{(Number(qtdProduzidaInput) - opParaConcluir.quantidadePlanejada).toFixed(2)}{' '}
                        {opParaConcluir.unidadeMedida} entra no estoque do produto acabado.
                      </span>
                    ) : (
                      <span className="text-rose-700">
                        ▼ Rendimento {(Number(qtdProduzidaInput) - opParaConcluir.quantidadePlanejada).toFixed(2)}{' '}
                        {opParaConcluir.unidadeMedida} abaixo do planejado.
                      </span>
                    )}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-slate-500">
                  Os insumos saem do estoque na quantidade da receita planejada, convertida para a unidade do insumo. O produto acabado entra com a quantidade real.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setOpParaConcluir(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={concluindoOp}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{concluindoOp ? 'Concluindo...' : 'Confirmar & Baixar Insumos'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nova Ordem de Produção */}
      {modalNovaOpAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <ChefHat className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Nova Ordem de Produção (OP)</h3>
                  <p className="text-[11px] text-slate-400">Planejamento de lotes, encomendas e verificação MRP</p>
                </div>
              </div>
              <button onClick={() => setModalNovaOpAberto(false)} className="text-slate-400 hover:text-white p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCriarOp} className="p-4 space-y-4 overflow-y-auto flex-1">
              {erroModalOp && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{erroModalOp}</span>
                </div>
              )}
              <div className="flex gap-1 p-1 rounded-xl bg-slate-100">
                {([
                  ['lote', 'Lote'],
                  ['destino', 'Destino'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAbaNovaOp(id)}
                    className={`flex-1 px-3 py-1.5 rounded-lg text-xs font-black ${
                      abaNovaOp === id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className={abaNovaOp === 'lote' ? '' : 'hidden'}>
                <label className="block text-xs font-bold text-slate-700 mb-1">Produto a Produzir *</label>
                {idsComComposicao.length === 0 && (
                  <p className="mb-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5">
                    Nenhum produto tem ficha técnica. Cadastre a composição para liberar a ordem.{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setModalNovaOpAberto(false);
                        setActiveTab('cad_produtos');
                      }}
                      className="underline font-black"
                    >
                      Abrir produtos
                    </button>
                  </p>
                )}
                <select
                  value={produtoSelecionadoId}
                  onChange={(e) => setProdutoSelecionadoId(e.target.value)}
                  required
                  className="w-full text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">
                    {idsComComposicao.length === 0 ? 'Nenhum produto com composição' : 'Selecione o produto...'}
                  </option>
                  {produtos
                    .filter((p) => idsComComposicao.includes(p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {rotuloProduto(p)}
                      </option>
                    ))}
                </select>
              </div>

              {rolesDisponiveis.length > 0 && (
                <div className={abaNovaOp === 'lote' ? '' : 'hidden'}>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Cargo Responsável (Fila / Setor)</label>
                  <select
                    value={roleSelecionadoId}
                    onChange={(e) => setRoleSelecionadoId(e.target.value)}
                    className="w-full text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-800 font-medium"
                  >
                    <option value="">Padrão (Cozinha / Produção)</option>
                    {rolesDisponiveis.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} {r.currentHolder ? `— Titular: ${r.currentHolder.userName}` : '(Vago)'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={`grid grid-cols-2 gap-3 ${abaNovaOp === 'lote' ? '' : 'hidden'}`}>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Quantidade a Produzir *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={quantidadePlanejada}
                    onChange={(e) => setQuantidadePlanejada(Number(e.target.value))}
                    required
                    className="w-full text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-800 font-black"
                  />
                  {sugestaoConsumoOp && (
                    <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-slate-600">
                      <span>
                        Est: <strong>{sugestaoConsumoOp.estoqueAtual}</strong> • Média:{' '}
                        <strong>{sugestaoConsumoOp.consumoMedio}/dia</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuantidadePlanejada(sugestaoConsumoOp.sugerida)}
                        className="px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-black cursor-pointer"
                        title={`Sugerir reposição para ${regrasOp.diasCoberturaConsumoOp} dias (lote mín. ${regrasOp.loteMinimoOpAutomatica})`}
                      >
                        Sugerir {sugestaoConsumoOp.sugerida}
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Unidade do produto</label>
                  <div className="w-full text-xs bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-black">
                    {produtoSelecionadoId ? unidadeMedida : '—'}
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">A ficha técnica vale para 1 {produtoSelecionadoId ? unidadeMedida : 'unidade'}.</p>
                </div>
              </div>

              <div className={abaNovaOp === 'destino' ? '' : 'hidden'}>
                <label className="block text-xs font-bold text-slate-700 mb-1">Destino da Produção *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTipoOrigem('SOB_ENCOMENDA')}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all flex items-center gap-2 ${
                      tipoOrigem === 'SOB_ENCOMENDA'
                        ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-400/30'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4 text-amber-600" />
                    <div>
                      <div>Sob Encomenda</div>
                      <div className="text-[10px] font-normal text-slate-500">Vinculada a pedido/cliente</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTipoOrigem('PARA_ESTOQUE')}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all flex items-center gap-2 ${
                      tipoOrigem === 'PARA_ESTOQUE'
                        ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-400/30'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <Factory className="w-4 h-4 text-amber-600" />
                    <div>
                      <div>Para Estoque</div>
                      <div className="text-[10px] font-normal text-slate-500">Vitrine ou revenda</div>
                    </div>
                  </button>
                </div>
              </div>

              {tipoOrigem === 'SOB_ENCOMENDA' && (
                <div className={`space-y-3 bg-blue-50/60 p-3 rounded-xl border border-blue-100 ${abaNovaOp === 'destino' ? '' : 'hidden'}`}>
                  <div>
                    <label className="block text-xs font-bold text-blue-900 mb-1">Vincular a Pedido (Opcional)</label>
                    <select
                      value={pedidoSelecionadoId}
                      onChange={(e) => {
                        const pedId = e.target.value;
                        setPedidoSelecionadoId(pedId);
                        const ped = pedidosElegiveisEncomenda.find((p) => p.id === pedId);
                        if (ped?.clienteId) setClienteSelecionadoId(ped.clienteId);
                      }}
                      className="w-full text-xs bg-white border border-blue-200 rounded-xl px-3 py-2 text-slate-800 font-medium"
                    >
                      <option value="">Sem vínculo direto de pedido...</option>
                      {pedidosElegiveisEncomenda.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.codigo} — {p.cliente?.nome} ({p.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-blue-900 mb-1">Cliente da Encomenda</label>
                    <select
                      value={clienteSelecionadoId}
                      onChange={(e) => {
                        const clienteId = e.target.value;
                        setClienteSelecionadoId(clienteId);
                        if (!pedidoSelecionadoId) return;
                        const pedido = pedidosElegiveisEncomenda.find((p) => p.id === pedidoSelecionadoId);
                        if (pedido && clienteId && pedido.clienteId !== clienteId) setPedidoSelecionadoId('');
                      }}
                      className="w-full text-xs bg-white border border-blue-200 rounded-xl px-3 py-2 text-slate-800 font-medium"
                    >
                      <option value="">Selecione o cliente (opcional)...</option>
                      {clientes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome} ({c.telefone}) - {c.bairroNome}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-bold text-blue-900 mb-1">Data de Entrega</label>
                      <input
                        type="date"
                        value={dataPrevisao}
                        onChange={(e) => setDataPrevisao(e.target.value)}
                        className="w-full text-xs bg-white border border-blue-200 rounded-xl px-3 py-1.5 text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-blue-900 mb-1">Horário Previsto</label>
                      <input
                        type="time"
                        value={horaPrevisao}
                        onChange={(e) => setHoraPrevisao(e.target.value)}
                        className="w-full text-xs bg-white border border-blue-200 rounded-xl px-3 py-1.5 text-slate-800"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Preview MRP da Explosão de Insumos */}
              <div className={`p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2 ${abaNovaOp === 'lote' ? '' : 'hidden'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-amber-500" />
                    Insumos Calculados (MRP):
                  </span>
                  {carregandoEstrutura && (
                    <span className="text-[10px] text-amber-600 font-medium animate-pulse">Carregando receita...</span>
                  )}
                </div>

                {estruturaProduto.length > 0 ? (
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {estruturaProduto.map((item) => {
                      const totalRec = Number((item.quantidadeNecessaria * quantidadePlanejada).toFixed(3));
                      const prodIns = produtos.find((p) => p.id === item.insumoId);
                      const fator = fatorUnidadeInsumo(item.unidadeMedida, prodIns?.unidadeMedida);
                      const necEst = totalRec * fator;
                      const estDisp = Number(prodIns?.estoqueCheio ?? prodIns?.estoqueAtual ?? 0);
                      const reservado = reservaPorInsumoId.get(item.insumoId) || 0;
                      const saldoLivre = Math.max(0, estDisp - reservado);
                      const insuficiente = saldoLivre + 0.0001 < necEst;

                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between text-xs p-1.5 rounded border ${
                            insuficiente ? 'bg-rose-50 border-rose-200' : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="truncate max-w-[200px]">
                            <span className="text-slate-700 font-medium block truncate">{rotuloComCodigo(prodIns?.codigo, item.insumoNome || 'Insumo')}</span>
                            <span className={`text-[10px] font-mono ${insuficiente ? 'text-rose-700 font-bold' : 'text-slate-500'}`}>
                              Livre: {saldoLivre.toFixed(2)} {prodIns?.unidadeMedida || item.unidadeMedida}
                              {reservado > 0 ? ` (Res: ${reservado.toFixed(2)})` : ''}
                            </span>
                          </div>
                          <span className="font-mono font-bold text-slate-900">
                            {totalRec} {item.unidadeMedida}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    {produtoSelecionadoId
                      ? 'Este produto ainda não possui insumos na Ficha Técnica.'
                      : 'Selecione um produto acima para visualizar os insumos necessários.'}
                  </p>
                )}
              </div>

              <div className={abaNovaOp === 'destino' ? '' : 'hidden'}>
                <label className="block text-xs font-bold text-slate-700 mb-1">Observações de Preparo / Produção</label>
                <textarea
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Ex: Ponto de cocção, embalagem térmica, observações do lote..."
                  className="w-full text-xs bg-slate-50 border border-slate-300 rounded-xl p-2 text-slate-800"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalNovaOpAberto(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoOp || !produtoSelecionadoId}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-all shadow-sm disabled:opacity-50"
                >
                  {salvandoOp ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>Criar Ordem de Produção</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
