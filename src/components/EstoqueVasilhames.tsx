import React, { useState, useEffect, useMemo } from 'react';
import {
  Cliente,
  ComodatoVasilhame,
  MovimentacaoEstoque,
  Produto,
  TipoMovimentacaoEstoque,
  TipoVasilhame,
  Usuario,
} from '../types';
import { formatarMoeda, formatarDataHora, imprimirReciboDevolucaoCasco } from '../lib/thermalPrinter';
import { nomeItemComCodigo, rotuloProduto } from '../lib/produto';
import { DataTable, DataTableColumn, RowActionMenu } from './DataTable';
import {
  Layers,
  Flame,
  Droplet,
  Truck,
  Users,
  Warehouse,
  Plus,
  Minus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Search,
  X,
  History,
  ShieldCheck,
  ClipboardList,
  Printer,
  Ticket,
  Cylinder,
} from 'lucide-react';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { useFeedback } from './FeedbackSystem';
import { useModules } from '../contexts/TenantContext';

interface Props {
  produtos: Produto[];
  usuarioLogado?: Usuario | null;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onEstoqueAtualizado: () => void;
}

function imprimirTermoComodatoTermico(
  registro: ComodatoVasilhame,
  cliente?: Cliente | null,
  empresaNome?: string,
  empresaTel?: string,
  onPopupBlocked?: () => void
) {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const isVale = registro.tipoRegistro === 'VALE_GAS_PRE_PAGO';
  const titulo = isVale ? 'COMPROVANTE VALE-GAS / AGUA PRE-PAGO' : 'TERMO DE COMODATO DE VASILHAME';
  const nomeVasilhame =
    registro.tipoVasilhame === 'P13'
      ? 'Botijao GLP P13 (13kg)'
      : registro.tipoVasilhame === 'P45'
      ? 'Cilindro GLP P45 (45kg)'
      : registro.tipoVasilhame === 'P20L'
      ? 'Galao Agua 20L'
      : registro.tipoVasilhame;

  const html = `<!DOCTYPE html>
<html>
  <head>
    <title>${esc(titulo)} - ${esc(registro.clienteNome)}</title>
    <style>
      @page { size: 80mm auto; margin: 0mm; }
      body { font-family: 'Courier New', monospace; font-size: 12px; line-height: 1.3; margin: 0; padding: 8px; width: 76mm; color: #000; }
      .center { text-align: center; }
      .bold { font-weight: bold; }
      .divider { border-bottom: 1px dashed #000; margin: 5px 0; }
      .double { border-bottom: 2px solid #000; margin: 6px 0; }
      .row { display: flex; justify-content: space-between; margin: 2px 0; }
      .box { border: 1px solid #000; padding: 5px; margin: 6px 0; font-size: 11px; }
    </style>
  </head>
  <body>
    <div class="center bold" style="font-size:14px;">${esc((empresaNome || 'DISTRIBUIDORA').toUpperCase())}</div>
    ${empresaTel ? `<div class="center">Tel: ${esc(empresaTel)}</div>` : ''}
    <div class="double"></div>
    <div class="center bold">${esc(titulo)}</div>
    <div class="center" style="font-size:10px;">Contrato: ${esc(registro.id)} • ${esc(formatarDataHora(registro.criadoEm))}</div>
    <div class="divider"></div>
    <div><strong>CLIENTE:</strong> ${esc(registro.clienteNome)}</div>
    ${cliente?.cpfCnpj ? `<div><strong>CPF/CNPJ:</strong> ${esc(cliente.cpfCnpj)}</div>` : ''}
    ${cliente?.telefone ? `<div><strong>TEL:</strong> ${esc(cliente.telefone)}</div>` : ''}
    ${cliente?.endereco ? `<div><strong>END:</strong> ${esc(cliente.endereco)}, ${esc(cliente.numero)}</div>` : ''}
    <div class="divider"></div>
    <div class="row"><span>Vasilhame:</span><span class="bold">${esc(nomeVasilhame)}</span></div>
    <div class="row"><span>Qtd. Contratada:</span><span class="bold">${esc(registro.quantidadeContratada)} un</span></div>
    <div class="row"><span>Saldo Atual:</span><span class="bold">${esc(registro.quantidadeSaldo)} un</span></div>
    <div class="row"><span>${isVale ? 'Valor Pago:' : 'Caucao/Garantia:'}</span><span class="bold">${esc(formatarMoeda(registro.valorCaucaoOuPago || 0))}</span></div>
    <div class="row"><span>Status:</span><span class="bold">${esc(registro.status)}</span></div>
    ${registro.observacoes ? `<div style="font-size:10px;margin-top:4px;"><strong>OBS:</strong> ${esc(registro.observacoes)}</div>` : ''}
    <div class="box">
      ${
        isVale
          ? 'O cliente possui credito pre-pago referente aos itens acima para retirada/entrega mediante apresentacao deste saldo.'
          : 'O(A) cliente acima identificado(a) recebe em regime de COMODATO os vasilhames descritos, comprometendo-se a devolve-los em perfeito estado quando encerrado o fornecimento.'
      }
    </div>
    <div class="double"></div>
    <div class="center" style="margin-top:22px;">_______________________________</div>
    <div class="center" style="font-size:10px;">Assinatura do Cliente</div>
    <div class="center" style="margin-top:16px;">_______________________________</div>
    <div class="center" style="font-size:10px;">Responsavel pela Base</div>
  </body>
</html>`;

  const w = window.open('', '_blank', 'width=400,height=600');
  if (!w) {
    onPopupBlocked?.();
    return;
  }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
}

export const EstoqueVasilhames: React.FC<Props> = ({
  produtos,
  usuarioLogado,
  isSuperAdmin: _isSuperAdmin = false,
  onEstoqueAtualizado,
}) => {
  const { toast } = useFeedback();
  const { empresa } = useModules();
  const [balanco, setBalanco] = useState<any>(null);
  const [carregando, setCarregando] = useState(false);
  const [erroTela, setErroTela] = useState<string | null>(null);
  const [modalAjusteAberto, setModalAjusteAberto] = useState(false);
  const [subTab, setSubTab] = useState<'historico' | 'pendencias' | 'comodatos'>('comodatos');

  // Ledger / Histórico State
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoEstoque[]>([]);
  const [carregandoMovs, setCarregandoMovs] = useState(false);
  const [filtroTipoMov, setFiltroTipoMov] = useState<string>('TODOS');

  // Vales-Casco / Pendências com Clientes State
  const [pendenciasClientes, setPendenciasClientes] = useState<any[]>([]);
  const [carregandoPendencias, setCarregandoPendencias] = useState(false);
  const [buscaPendencia, setBuscaPendencia] = useState('');
  const [modalLiquidarAberto, setModalLiquidarAberto] = useState(false);
  const [pendenciaSelecionada, setPendenciaSelecionada] = useState<any | null>(null);
  const [qtdLiquidar, setQtdLiquidar] = useState(1);
  const [motivoLiquidar, setMotivoLiquidar] = useState('');
  const [imprimirReciboCasco, setImprimirReciboCasco] = useState(true);
  const [salvandoLiquidacao, setSalvandoLiquidacao] = useState(false);

  // Comodatos & Vales Pré-Pagos
  const [comodatos, setComodatos] = useState<ComodatoVasilhame[]>([]);
  const [clientesLista, setClientesLista] = useState<Cliente[]>([]);
  const [carregandoComodatos, setCarregandoComodatos] = useState(false);
  const [buscaComodato, setBuscaComodato] = useState('');
  const [modalComodatoAberto, setModalComodatoAberto] = useState(false);
  const [salvandoComodato, setSalvandoComodato] = useState(false);
  const [comClienteId, setComClienteId] = useState('');
  const [comTipoRegistro, setComTipoRegistro] = useState<'COMODATO' | 'VALE_GAS_PRE_PAGO'>('COMODATO');
  const [comTipoVasilhame, setComTipoVasilhame] = useState<TipoVasilhame>('P13');
  const [comQuantidade, setComQuantidade] = useState<number>(1);
  const [comValor, setComValor] = useState<number>(0);
  const [comMovimentarBase, setComMovimentarBase] = useState(false);
  const [comObservacoes, setComObservacoes] = useState('');

  // Form State para Novo Ajuste / Entrada
  const [formProdutoId, setFormProdutoId] = useState<string>(produtos[0]?.id || '');
  const [formTipoMov, setFormTipoMov] = useState<TipoMovimentacaoEstoque>('ENTRADA');
  const [formOperacaoAjuste, setFormOperacaoAjuste] = useState<'SOMAR' | 'SUBTRAIR'>('SOMAR');
  const [formQtdCheio, setFormQtdCheio] = useState<number>(10);
  const [formQtdVazio, setFormQtdVazio] = useState<number>(0);
  const [formMotivo, setFormMotivo] = useState<string>('');
  const [salvandoAjuste, setSalvandoAjuste] = useState(false);

  useEffect(() => {
    if (!formProdutoId && produtos.length > 0) {
      setFormProdutoId(produtos[0].id);
    }
  }, [produtos, formProdutoId]);

  const reportarErro = (mensagem: string) => {
    setErroTela(mensagem);
    toast.erro(mensagem);
  };

  const carregarBalanco = async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/vasilhames/balanco');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.erro || 'Erro ao carregar balanço de vasilhames.');
      setBalanco(data);
    } catch (e: any) {
      reportarErro(e.message || 'Falha ao carregar balanço de vasilhames.');
    } finally {
      setCarregando(false);
    }
  };

  const carregarMovimentacoes = async () => {
    setCarregandoMovs(true);
    try {
      const res = await fetch('/api/estoque/movimentacoes');
      const data = await res.json().catch(() => []);
      if (!res.ok) throw new Error(data.error || data.erro || 'Erro ao carregar movimentações.');
      setMovimentacoes(Array.isArray(data) ? data : []);
    } catch (e: any) {
      reportarErro(e.message || 'Falha ao carregar movimentações.');
    } finally {
      setCarregandoMovs(false);
    }
  };

  const carregarPendencias = async () => {
    setCarregandoPendencias(true);
    try {
      const res = await fetch('/api/vasilhames/pendencias-clientes');
      const data = await res.json().catch(() => []);
      if (!res.ok) throw new Error(data.error || data.erro || 'Erro ao carregar pendências de cascos.');
      setPendenciasClientes(Array.isArray(data) ? data : []);
    } catch (e: any) {
      reportarErro(e.message || 'Falha ao carregar pendências de clientes.');
    } finally {
      setCarregandoPendencias(false);
    }
  };

  const carregarComodatos = async () => {
    setCarregandoComodatos(true);
    try {
      const [resCom, resCli] = await Promise.all([
        fetch('/api/vasilhames/comodatos'),
        fetch('/api/clientes'),
      ]);
      const dataCom = await resCom.json().catch(() => []);
      if (!resCom.ok) throw new Error(dataCom.error || 'Erro ao carregar comodatos e vales.');
      setComodatos(Array.isArray(dataCom) ? dataCom : []);

      if (resCli.ok) {
        const dataCli = await resCli.json().catch(() => []);
        if (Array.isArray(dataCli)) {
          setClientesLista(dataCli);
          if (!comClienteId && dataCli.length > 0) setComClienteId(dataCli[0].id);
        }
      }
    } catch (e: any) {
      reportarErro(e.message || 'Falha ao carregar comodatos.');
    } finally {
      setCarregandoComodatos(false);
    }
  };

  useEffect(() => {
    carregarBalanco();
    carregarMovimentacoes();
    carregarPendencias();
    carregarComodatos();
  }, [produtos]);

  const resumoP45 = useMemo(() => {
    if (balanco?.p45) return balanco.p45;
    const prodsP45 = produtos.filter((p) => p.tipoVasilhame === 'P45');
    const baseCheios = prodsP45.reduce((acc, p) => acc + (p.estoqueCheio || 0), 0);
    const baseVazios = prodsP45.reduce((acc, p) => acc + (p.estoqueVazio || 0), 0);
    const pendenteClientes = pendenciasClientes
      .filter((p) => p.tipoVasilhame === 'P45')
      .reduce((acc, p) => acc + (p.quantidadePendente || 0), 0);
    return {
      tipo: 'P45 (Cilindro Industrial 45kg)',
      baseCheios,
      baseVazios,
      emTransitoEntregadores: 0,
      pendenteClientes,
      totalPatrimonio: baseCheios + baseVazios + pendenteClientes,
    };
  }, [balanco, produtos, pendenciasClientes]);

  const handleLiquidarPendencia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendenciaSelecionada) return;

    setSalvandoLiquidacao(true);
    setErroTela(null);
    try {
      const res = await fetch('/api/vasilhames/liquidar-pendencia-cliente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clienteId: pendenciaSelecionada.clienteId,
          tipoVasilhame: pendenciaSelecionada.tipoVasilhame,
          quantidadeDevolvida: qtdLiquidar,
          motivo: motivoLiquidar || 'Devolução física de casco na base / portaria',
          usuarioResponsavel: usuarioLogado?.nome || 'Operador de Base',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.erro || 'Não foi possível liquidar a pendência de casco.');
      }

      const snapshot = {
        clienteNome: pendenciaSelecionada.clienteNome,
        telefone: pendenciaSelecionada.telefone,
        tipoVasilhame: pendenciaSelecionada.tipoVasilhame,
        quantidadeDevolvida: qtdLiquidar,
        pendenteAnterior: Number(pendenciaSelecionada.quantidadePendente || 0),
        pendenteAtual: Math.max(0, Number(pendenciaSelecionada.quantidadePendente || 0) - qtdLiquidar),
        motivo: motivoLiquidar || 'Devolução física de casco na base / portaria',
        operador: usuarioLogado?.nome || 'Operador de Base',
      };
      setModalLiquidarAberto(false);
      setPendenciaSelecionada(null);
      setMotivoLiquidar('');
      toast.sucesso(`Devolução de ${qtdLiquidar}x ${snapshot.tipoVasilhame} registrada!`);
      onEstoqueAtualizado();
      await Promise.all([carregarBalanco(), carregarMovimentacoes(), carregarPendencias()]);
      if (imprimirReciboCasco) {
        imprimirReciboDevolucaoCasco(snapshot, empresa);
      }
    } catch (err: any) {
      reportarErro(err.message || 'Erro ao liquidar pendência.');
    } finally {
      setSalvandoLiquidacao(false);
    }
  };

  const handleSalvarAjuste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProdutoId) return;

    const prod = produtos.find((p) => p.id === formProdutoId);
    if (!prod) return;

    const qtdCheio = Math.max(0, Number(formQtdCheio) || 0);
    const qtdVazio = Math.max(0, Number(formQtdVazio) || 0);
    if (qtdCheio === 0 && qtdVazio === 0) {
      toast.aviso('Informe ao menos uma quantidade de cheios ou vazios.');
      return;
    }

    setSalvandoAjuste(true);
    setErroTela(null);
    try {
      if (formTipoMov === 'DEVOLUCAO_AVARIA' || formTipoMov === 'AJUSTE_MANUAL') {
        const sinal = formTipoMov === 'DEVOLUCAO_AVARIA' || formOperacaoAjuste === 'SUBTRAIR' ? -1 : 1;
        const deltaCheio = sinal * qtdCheio;
        const deltaVazio = sinal * qtdVazio;

        const res = await fetch('/api/estoque/ajustar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            produtoId: formProdutoId,
            tipoMovimentacao: formTipoMov,
            operacao: sinal > 0 ? 'ENTRADA' : 'SAIDA',
            direcao: sinal > 0 ? 'SOMAR' : 'SUBTRAIR',
            deltaCheio,
            deltaVazio,
            quantidadeCheio: qtdCheio,
            quantidadeVazio: qtdVazio,
            motivo:
              formMotivo.trim() ||
              (formTipoMov === 'DEVOLUCAO_AVARIA'
                ? 'Descarte / baixa por vasilhame avariado'
                : `Ajuste manual (${sinal > 0 ? 'acréscimo' : 'redução'})`),
            usuarioResponsavel: usuarioLogado?.nome || 'Operador de Base',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || data.erro || 'Falha ao salvar ajuste de estoque.');
        }

        // Garantia adicional se um endpoint antigo tiver aplicado sinal invertido em vazios/cheios:
        // Se o produto retornado não refletir o delta esperado no modo descarte/subtração, corrigimos via PUT /estoque
        const prodRet = data.produto as Produto | undefined;
        const cheioEsperado = Math.max(0, prod.estoqueCheio + deltaCheio);
        const vazioEsperado = Math.max(0, prod.estoqueVazio + deltaVazio);
        if (prodRet && (prodRet.estoqueCheio !== cheioEsperado || prodRet.estoqueVazio !== vazioEsperado)) {
          await fetch(`/api/produtos/${prod.id}/estoque`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              estoqueCheio: cheioEsperado,
              estoqueVazio: vazioEsperado,
              motivo: formMotivo.trim() || `Correção de saldo (${formTipoMov})`,
              usuarioResponsavel: usuarioLogado?.nome || 'Operador de Base',
            }),
          });
        }
      } else {
        // ENTRADA normal de carga (entra cheios, opcionalmente devolve vazios)
        const res = await fetch('/api/estoque/ajustar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            produtoId: formProdutoId,
            tipoMovimentacao: 'ENTRADA',
            operacao: 'ENTRADA',
            quantidadeCheio: qtdCheio,
            quantidadeVazio: qtdVazio,
            motivo: formMotivo.trim() || 'Entrada de carga de vasilhames',
            usuarioResponsavel: usuarioLogado?.nome || 'Operador de Base',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || data.erro || 'Falha ao registrar entrada de carga.');
        }
      }

      setModalAjusteAberto(false);
      setFormMotivo('');
      toast.sucesso('Movimentação de vasilhames registrada com sucesso!');
      onEstoqueAtualizado();
      await Promise.all([carregarBalanco(), carregarMovimentacoes()]);
    } catch (err: any) {
      reportarErro(err.message || 'Erro ao salvar ajuste de estoque.');
    } finally {
      setSalvandoAjuste(false);
    }
  };

  const handleCriarComodato = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comClienteId) {
      toast.aviso('Selecione um cliente.');
      return;
    }
    setSalvandoComodato(true);
    setErroTela(null);
    try {
      const res = await fetch('/api/vasilhames/comodatos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clienteId: comClienteId,
          tipoRegistro: comTipoRegistro,
          tipoVasilhame: comTipoVasilhame,
          quantidadeContratada: Number(comQuantidade) || 1,
          valorCaucaoOuPago: Number(comValor) || 0,
          movimentarEstoqueBase: comTipoRegistro === 'COMODATO' ? comMovimentarBase : false,
          observacoes: comObservacoes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao criar contrato de comodato / vale.');
      }
      setModalComodatoAberto(false);
      setComObservacoes('');
      setComValor(0);
      toast.sucesso(
        comTipoRegistro === 'COMODATO'
          ? 'Termo de Comodato registrado!'
          : 'Carteira Vale Pré-Pago criada!'
      );
      await carregarComodatos();
      if (comMovimentarBase) {
        onEstoqueAtualizado();
        await Promise.all([carregarBalanco(), carregarMovimentacoes()]);
      }
    } catch (err: any) {
      reportarErro(err.message || 'Falha ao salvar comodato.');
    } finally {
      setSalvandoComodato(false);
    }
  };

  const handleBaixarSaldoComodato = async (reg: ComodatoVasilhame, qtd: number) => {
    try {
      const res = await fetch(`/api/vasilhames/comodatos/${reg.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baixarQuantidade: qtd }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível baixar saldo.');
      }
      toast.sucesso(`Baixa de ${qtd} unidade(s) registrada em ${reg.clienteNome}.`);
      await carregarComodatos();
    } catch (err: any) {
      reportarErro(err.message || 'Erro ao baixar saldo.');
    }
  };

  const comodatosFiltrados = comodatos.filter((c) => {
    if (!buscaComodato.trim()) return true;
    const q = buscaComodato.toLowerCase();
    return (
      c.clienteNome.toLowerCase().includes(q) ||
      c.tipoVasilhame.toLowerCase().includes(q) ||
      c.tipoRegistro.toLowerCase().includes(q)
    );
  });

  const tabsVasilhames: TabItem<'historico' | 'pendencias' | 'comodatos'>[] = [
    { id: 'comodatos', label: 'Comodatos & Vales Pré-Pagos', badge: comodatos.filter((c) => c.status === 'ATIVO').length, icon: Ticket },
    { id: 'pendencias', label: 'Vales-Casco (Rota)', badge: pendenciasClientes.length, icon: ClipboardList },
    { id: 'historico', label: 'Livro-Razão', badge: movimentacoes.length, icon: History },
  ];

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
        <button
          onClick={() => setModalAjusteAberto(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-all shadow-xs active:scale-95 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Ajuste / Entrada</span>
        </button>

        <button
          onClick={() => {
            carregarBalanco();
            carregarMovimentacoes();
            carregarPendencias();
            carregarComodatos();
          }}
          title="Recarregar dados do estoque"
          className="p-1.5 rounded-xl border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors shadow-2xs shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${carregando || carregandoMovs ? 'animate-spin' : ''}`} />
        </button>
      </TopBarActions>

      {erroTela && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{erroTela}</span>
          </div>
          <button onClick={() => setErroTela(null)} className="text-rose-500 hover:text-rose-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Overview Balance Cards (P13, Água 20L e P45) */}
      {balanco && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* Card P13 */}
          <div className="bg-[#eaecf0] p-3.5 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-amber-500 text-white shadow-xs">
                  <Flame className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-xs">{balanco.p13.tipo}</h3>
                  <span className="text-[10px] text-slate-500">Patrimônio Ativo</span>
                </div>
              </div>
              <span className="text-base font-black text-amber-700 font-mono">{balanco.p13.totalPatrimonio} un</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-emerald-700 font-bold text-[10px]">
                  <Warehouse className="w-3 h-3" /> Cheios
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{balanco.p13.baseCheios}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-amber-700 font-bold text-[10px]">
                  <Layers className="w-3 h-3" /> Vazios
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{balanco.p13.baseVazios}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-blue-700 font-bold text-[10px]">
                  <Truck className="w-3 h-3" /> Rota
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{balanco.p13.emTransitoEntregadores}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-rose-700 font-bold text-[10px]">
                  <Users className="w-3 h-3" /> Clientes
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{balanco.p13.pendenteClientes}</div>
              </div>
            </div>
          </div>

          {/* Card Água 20L */}
          <div className="bg-[#eaecf0] p-3.5 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-blue-600 text-white shadow-xs">
                  <Droplet className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-xs">{balanco.p20l.tipo}</h3>
                  <span className="text-[10px] text-slate-500">Patrimônio Ativo</span>
                </div>
              </div>
              <span className="text-base font-black text-blue-700 font-mono">{balanco.p20l.totalPatrimonio} un</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-emerald-700 font-bold text-[10px]">
                  <Warehouse className="w-3 h-3" /> Cheios
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{balanco.p20l.baseCheios}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-amber-700 font-bold text-[10px]">
                  <Layers className="w-3 h-3" /> Vazios
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{balanco.p20l.baseVazios}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-blue-700 font-bold text-[10px]">
                  <Truck className="w-3 h-3" /> Rota
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{balanco.p20l.emTransitoEntregadores}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-rose-700 font-bold text-[10px]">
                  <Users className="w-3 h-3" /> Clientes
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{balanco.p20l.pendenteClientes}</div>
              </div>
            </div>
          </div>

          {/* Card P45 */}
          <div className="bg-[#eaecf0] p-3.5 rounded-xl border border-slate-200 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-orange-600 text-white shadow-xs">
                  <Cylinder className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-xs">{resumoP45.tipo}</h3>
                  <span className="text-[10px] text-slate-500">Patrimônio Industrial</span>
                </div>
              </div>
              <span className="text-base font-black text-orange-700 font-mono">{resumoP45.totalPatrimonio} un</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-xs">
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-emerald-700 font-bold text-[10px]">
                  <Warehouse className="w-3 h-3" /> Cheios
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{resumoP45.baseCheios}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-amber-700 font-bold text-[10px]">
                  <Layers className="w-3 h-3" /> Vazios
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{resumoP45.baseVazios}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-blue-700 font-bold text-[10px]">
                  <Truck className="w-3 h-3" /> Rota
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{resumoP45.emTransitoEntregadores}</div>
              </div>
              <div className="p-2 bg-slate-50 rounded-lg border border-slate-200/80 space-y-0.5">
                <div className="flex items-center gap-1 text-rose-700 font-bold text-[10px]">
                  <Users className="w-3 h-3" /> Clientes
                </div>
                <div className="text-sm font-black text-slate-900 font-mono">{resumoP45.pendenteClientes}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Navegação Oficial em Pílulas na Barra Superior */}
      <TopBarTabs>
        <SegmentedTabs
          tabs={tabsVasilhames}
          activeTab={subTab}
          onChange={(tab) => setSubTab(tab)}
          variant="topbar"
          size="sm"
        />
      </TopBarTabs>

      {/* VIEW 2: Comodatos & Vales Pré-Pagos */}
      {subTab === 'comodatos' && (
        <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-black text-slate-900 text-xs sm:text-sm flex items-center gap-2">
                <Ticket className="w-4 h-4 text-indigo-600" />
                <span>Contratos de Comodato & Carteiras de Vale-Gás / Água Pré-Pago</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                Controle cascos emprestados sob contrato de comodato (com termo térmico 80mm) e saldos pré-pagos com baixa unitária.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={carregarComodatos}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${carregandoComodatos ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
              <button
                onClick={() => setModalComodatoAberto(true)}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Novo Contrato / Vale</span>
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={buscaComodato}
              onChange={(e) => setBuscaComodato(e.target.value)}
              placeholder="Buscar contrato por cliente, tipo de casco ou modalidade..."
              className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 font-medium"
            />
          </div>

          <DataTable
            rows={comodatosFiltrados}
            rowKey={(reg) => reg.id}
            exportFilename="comodatos-e-vales"
            emptyMessage="Nenhum contrato de comodato ou vale pré-pago encontrado."
            columns={[
              {
                key: 'cliente',
                label: 'Cliente',
                getter: (reg) => reg.clienteNome,
                tdClassName: 'font-bold text-slate-900 dark:text-slate-100 max-w-[180px] truncate',
                render: (reg) => (
                  <span title={`${reg.clienteNome} • ${formatarDataHora(reg.criadoEm)}`}>
                    {reg.clienteNome}
                  </span>
                ),
              },
              {
                key: 'modalidade',
                label: 'Modalidade',
                getter: (reg) => (reg.tipoRegistro === 'COMODATO' ? 'Comodato' : 'Vale Pré-Pago'),
                render: (reg) => (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      reg.tipoRegistro === 'COMODATO'
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                    }`}
                  >
                    {reg.tipoRegistro === 'COMODATO' ? 'Comodato' : 'Vale Pré-Pago'}
                  </span>
                ),
              },
              {
                key: 'casco',
                label: 'Casco',
                getter: (reg) => reg.tipoVasilhame,
                tdClassName: 'font-mono font-bold text-slate-800 dark:text-slate-200',
                render: (reg) => reg.tipoVasilhame,
              },
              {
                key: 'saldo',
                label: 'Saldo / Contratado',
                type: 'number',
                align: 'center',
                getter: (reg) => reg.quantidadeSaldo,
                tdClassName: 'font-mono',
                render: (reg) => (
                  <>
                    <strong className="text-indigo-700 dark:text-indigo-400">{reg.quantidadeSaldo}</strong> / {reg.quantidadeContratada} un
                  </>
                ),
              },
              {
                key: 'valor',
                label: 'Caução / Valor',
                type: 'currency',
                align: 'right',
                getter: (reg) => Number(reg.valorCaucaoOuPago || 0),
                tdClassName: 'font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap',
                render: (reg) => formatarMoeda(reg.valorCaucaoOuPago || 0),
              },
              {
                key: 'status',
                label: 'Status',
                align: 'center',
                getter: (reg) => reg.status,
                render: (reg) => (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      reg.status === 'ATIVO'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {reg.status}
                  </span>
                ),
              },
              {
                key: 'acoes',
                label: 'Ações',
                align: 'right',
                filterable: false,
                exportable: false,
                render: (reg) => {
                  const cliObj = clientesLista.find((c) => c.id === reg.clienteId);
                  const podeBaixar = reg.status === 'ATIVO' && reg.quantidadeSaldo > 0;
                  return (
                    <RowActionMenu
                      primary={
                        podeBaixar
                          ? {
                              label: reg.tipoRegistro === 'VALE_GAS_PRE_PAGO' ? '-1 Consumir' : '-1 Devolver',
                              onClick: () => handleBaixarSaldoComodato(reg, 1),
                              className:
                                'px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] cursor-pointer',
                            }
                          : undefined
                      }
                      items={[
                        {
                          label: 'Imprimir Termo 80mm',
                          icon: <Printer className="w-3.5 h-3.5" />,
                          onClick: () =>
                            imprimirTermoComodatoTermico(
                              reg,
                              cliObj,
                              empresa?.nomeFantasia,
                              empresa?.telefone,
                              () => toast.aviso('Pop-up bloqueado pelo navegador. Libere pop-ups para imprimir.')
                            ),
                        },
                      ]}
                    />
                  );
                },
              },
            ] as DataTableColumn<ComodatoVasilhame>[]}
          />
        </div>
      )}

      {/* VIEW 3: Livro-Razão & Histórico de Movimentações */}
      {subTab === 'historico' && (
        <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
            <div>
              <h3 className="font-black text-slate-900 text-xs sm:text-sm">
                Histórico & Livro-Razão de Movimentações
              </h3>
              <p className="text-[11px] text-slate-500">
                Auditoria contínua de entradas, saídas, retorno de rotas, descartes de avaria e inventários.
              </p>
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs overflow-x-auto">
              {['TODOS', 'ENTRADA', 'SAIDA_VENDA', 'AJUSTE_MANUAL', 'DEVOLUCAO_AVARIA'].map((tipo) => (
                <button
                  key={tipo}
                  onClick={() => setFiltroTipoMov(tipo)}
                  className={`px-2.5 py-1 rounded-md font-bold transition-all ${
                    filtroTipoMov === tipo ? 'bg-[#eaecf0] text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {tipo.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <DataTable
            rows={movimentacoes.filter((m) => filtroTipoMov === 'TODOS' || m.tipoMovimentacao === filtroTipoMov)}
            rowKey={(mov) => mov.id}
            exportFilename="livro-razao-vasilhames"
            emptyMessage="Nenhuma movimentação registrada."
            columns={[
              {
                key: 'data',
                label: 'Data / Hora',
                type: 'date',
                getter: (mov) => mov.timestamp,
                tdClassName: 'font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap',
                render: (mov) => formatarDataHora(mov.timestamp),
              },
              {
                key: 'tipo',
                label: 'Tipo Movimentação',
                getter: (mov) => mov.tipoMovimentacao.replace('_', ' '),
                render: (mov) => (
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                      mov.tipoMovimentacao === 'ENTRADA'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : mov.tipoMovimentacao === 'SAIDA_VENDA'
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                        : mov.tipoMovimentacao === 'DEVOLUCAO_AVARIA'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {mov.tipoMovimentacao.replace('_', ' ')}
                  </span>
                ),
              },
              {
                key: 'produto',
                label: 'Produto',
                getter: (mov) => nomeItemComCodigo(mov, produtos),
                tdClassName: 'font-bold text-slate-900 dark:text-slate-100 max-w-[180px] truncate',
                render: (mov) => (
                  <span title={mov.tipoVasilhame ? `Casco: ${mov.tipoVasilhame}` : undefined}>
                    {nomeItemComCodigo(mov, produtos)}
                  </span>
                ),
              },
              {
                key: 'cheios',
                label: 'Cheios (Delta / Saldo)',
                type: 'number',
                align: 'center',
                getter: (mov) =>
                  typeof mov.estoqueCheioAtual === 'number' && typeof mov.estoqueCheioAnterior === 'number'
                    ? mov.estoqueCheioAtual - mov.estoqueCheioAnterior
                    : mov.tipoMovimentacao === 'ENTRADA' || mov.tipoMovimentacao === 'CANCELAMENTO_ESTORNO'
                    ? mov.quantidadeCheio
                    : -mov.quantidadeCheio,
                tdClassName: 'font-mono',
                render: (mov) => {
                  const deltaCheio =
                    typeof mov.estoqueCheioAtual === 'number' && typeof mov.estoqueCheioAnterior === 'number'
                      ? mov.estoqueCheioAtual - mov.estoqueCheioAnterior
                      : mov.tipoMovimentacao === 'ENTRADA' || mov.tipoMovimentacao === 'CANCELAMENTO_ESTORNO'
                      ? mov.quantidadeCheio
                      : -mov.quantidadeCheio;
                  return (
                    <span className="inline-flex items-center gap-1">
                      <span className={`font-black ${deltaCheio > 0 ? 'text-emerald-700 dark:text-emerald-400' : deltaCheio < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-500'}`}>
                        {deltaCheio > 0 ? `+${deltaCheio}` : deltaCheio}
                      </span>
                      <span className="text-[10px] text-slate-400">({mov.estoqueCheioAtual})</span>
                    </span>
                  );
                },
              },
              {
                key: 'vazios',
                label: 'Vazios (Delta / Saldo)',
                type: 'number',
                align: 'center',
                getter: (mov) =>
                  typeof mov.estoqueVazioAtual === 'number' && typeof mov.estoqueVazioAnterior === 'number'
                    ? mov.estoqueVazioAtual - mov.estoqueVazioAnterior
                    : mov.quantidadeVazio,
                tdClassName: 'font-mono',
                render: (mov) => {
                  const deltaVazio =
                    typeof mov.estoqueVazioAtual === 'number' && typeof mov.estoqueVazioAnterior === 'number'
                      ? mov.estoqueVazioAtual - mov.estoqueVazioAnterior
                      : mov.quantidadeVazio;
                  return (
                    <span className="inline-flex items-center gap-1">
                      <span className={`font-black ${deltaVazio > 0 ? 'text-amber-700 dark:text-amber-400' : deltaVazio < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-500'}`}>
                        {deltaVazio > 0 ? `+${deltaVazio}` : deltaVazio}
                      </span>
                      <span className="text-[10px] text-slate-400">({mov.estoqueVazioAtual})</span>
                    </span>
                  );
                },
              },
              {
                key: 'responsavel',
                label: 'Responsável / Motivo',
                getter: (mov) => mov.usuarioResponsavel || mov.entregadorNome || 'Sistema',
                tdClassName: 'max-w-[200px] truncate',
                render: (mov) => {
                  const resp = mov.usuarioResponsavel || mov.entregadorNome || 'Sistema';
                  const mot = mov.motivo || (mov.pedidoCodigo ? `Ref. #${mov.pedidoCodigo}` : '');
                  return (
                    <span title={mot ? `${resp} — ${mot}` : resp} className="text-xs">
                      <strong className="text-slate-800 dark:text-slate-200">{resp}</strong>
                      {mot && <span className="text-slate-500 dark:text-slate-400 italic"> • {mot}</span>}
                    </span>
                  );
                },
              },
            ] as DataTableColumn<MovimentacaoEstoque>[]}
          />
        </div>
      )}

      {/* VIEW 4: Vales-Casco & Vasilhames Pendentes com Clientes */}
      {subTab === 'pendencias' && (
        <div className="bg-[#eaecf0] p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-rose-600" />
                <h3 className="font-black text-slate-900 text-xs sm:text-sm">
                  Vales-Casco & Vasilhames Pendentes em Rota
                </h3>
              </div>
              <p className="text-[11px] text-slate-500">
                Acompanhe clientes que não devolveram o casco na baixa da entrega e liquide quando devolverem na base.
              </p>
            </div>
            <button
              onClick={carregarPendencias}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${carregandoPendencias ? 'animate-spin' : ''}`} />
              <span>Atualizar Ficha</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 bg-rose-50/70 rounded-xl border border-rose-200/60">
              <span className="text-[10px] font-bold text-rose-800 uppercase tracking-wide block">Clientes c/ Pendência</span>
              <span className="text-xl font-black text-rose-900 font-mono">
                {new Set(pendenciasClientes.map((p) => p.clienteId)).size}
              </span>
            </div>
            <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200/60">
              <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wide block">P13 Pendentes</span>
              <span className="text-xl font-black text-amber-900 font-mono">
                {pendenciasClientes.filter((p) => p.tipoVasilhame === 'P13').reduce((acc, curr) => acc + (curr.quantidadePendente || 0), 0)}
              </span>
            </div>
            <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200/60">
              <span className="text-[10px] font-bold text-blue-800 uppercase tracking-wide block">20L Pendentes</span>
              <span className="text-xl font-black text-blue-900 font-mono">
                {pendenciasClientes.filter((p) => p.tipoVasilhame === 'P20L').reduce((acc, curr) => acc + (curr.quantidadePendente || 0), 0)}
              </span>
            </div>
            <div className="p-3 bg-orange-50/70 rounded-xl border border-orange-200/60">
              <span className="text-[10px] font-bold text-orange-800 uppercase tracking-wide block">P45 Pendentes</span>
              <span className="text-xl font-black text-orange-900 font-mono">
                {pendenciasClientes.filter((p) => p.tipoVasilhame === 'P45').reduce((acc, curr) => acc + (curr.quantidadePendente || 0), 0)}
              </span>
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={buscaPendencia}
              onChange={(e) => setBuscaPendencia(e.target.value)}
              placeholder="Buscar cliente por nome, telefone ou tipo de vasilhame..."
              className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-[#eaecf0] focus:ring-2 focus:ring-rose-500 focus:outline-hidden text-xs text-slate-800 font-medium"
            />
          </div>

          <DataTable
            rows={pendenciasClientes.filter((p) => {
              if (!buscaPendencia.trim()) return true;
              const q = buscaPendencia.toLowerCase().trim();
              return (
                p.clienteNome.toLowerCase().includes(q) ||
                (p.telefone || '').includes(q) ||
                p.tipoVasilhame.toLowerCase().includes(q)
              );
            })}
            rowKey={(pend, idx) => `${pend.clienteId}-${pend.tipoVasilhame}-${idx}`}
            exportFilename="vales-casco-pendentes"
            emptyMessage="Nenhum vale-casco pendente com clientes."
            columns={[
              {
                key: 'cliente',
                label: 'Cliente',
                getter: (pend) => pend.clienteNome,
                tdClassName: 'font-bold text-slate-900 dark:text-slate-100 text-xs max-w-[180px] truncate',
                render: (pend) => (
                  <span title={pend.telefone ? `${pend.clienteNome} • ${pend.telefone}` : pend.clienteNome}>
                    {pend.clienteNome}
                  </span>
                ),
              },
              {
                key: 'casco',
                label: 'Tipo de Casco',
                getter: (pend) => pend.tipoVasilhame,
                render: (pend) => (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-black text-[11px] bg-amber-100 text-amber-900 border border-amber-300">
                    {pend.tipoVasilhame}
                  </span>
                ),
              },
              {
                key: 'quantidade',
                label: 'Qtd. Pendente',
                type: 'number',
                align: 'center',
                getter: (pend) => Number(pend.quantidadePendente) || 0,
                render: (pend) => (
                  <span className="inline-flex items-center justify-center min-w-7 px-2 py-0.5 rounded-md font-mono font-black text-xs bg-rose-100 text-rose-800 border border-rose-300">
                    {pend.quantidadePendente} un
                  </span>
                ),
              },
              {
                key: 'pedidos',
                label: 'Pedidos / Origem',
                getter: (pend) => (pend.pedidosAfetados?.length > 0 ? pend.pedidosAfetados.join(', ') : 'Histórico PDV'),
                render: (pend) => (
                  <div className="flex flex-wrap gap-1 max-w-xs">
                    {pend.pedidosAfetados?.length > 0 ? (
                      pend.pedidosAfetados.map((num: string, pIdx: number) => (
                        <span key={pIdx} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[10px] font-semibold">
                          #{num}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-400 text-[10px]">Histórico PDV</span>
                    )}
                  </div>
                ),
              },
              {
                key: 'ocorrencia',
                label: 'Última Ocorrência',
                type: 'date',
                getter: (pend) => pend.dataUltimaOcorrencia || '',
                tdClassName: 'text-slate-500 dark:text-slate-400 font-mono text-[10px] whitespace-nowrap',
                render: (pend) => (pend.dataUltimaOcorrencia ? formatarDataHora(pend.dataUltimaOcorrencia) : '-'),
              },
              {
                key: 'acao',
                label: 'Ação',
                align: 'right',
                filterable: false,
                exportable: false,
                render: (pend) => (
                  <button
                    onClick={() => {
                      setPendenciaSelecionada(pend);
                      setQtdLiquidar(pend.quantidadePendente || 1);
                      setMotivoLiquidar(`Devolução de vale-casco na base - Cliente: ${pend.clienteNome}`);
                      setModalLiquidarAberto(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Receber na Base</span>
                  </button>
                ),
              },
            ] as DataTableColumn<any>[]}
          />
        </div>
      )}

      {/* Modal Novo Comodato / Vale Pré-Pago */}
      {modalComodatoAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 text-indigo-800 font-black text-sm">
                <Ticket className="w-4 h-4 text-indigo-600" />
                <span>Novo Comodato ou Vale-Gás Pré-Pago</span>
              </div>
              <button onClick={() => setModalComodatoAberto(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCriarComodato} className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Modalidade *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setComTipoRegistro('COMODATO')}
                    className={`p-2 rounded-xl border font-bold text-left ${
                      comTipoRegistro === 'COMODATO'
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    📄 Contrato Comodato
                  </button>
                  <button
                    type="button"
                    onClick={() => setComTipoRegistro('VALE_GAS_PRE_PAGO')}
                    className={`p-2 rounded-xl border font-bold text-left ${
                      comTipoRegistro === 'VALE_GAS_PRE_PAGO'
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    🎟️ Vale Pré-Pago
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Cliente *</label>
                <select
                  required
                  value={comClienteId}
                  onChange={(e) => setComClienteId(e.target.value)}
                  className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-bold"
                >
                  <option value="">Selecione...</option>
                  {clientesLista.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} ({c.telefone})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Vasilhame *</label>
                  <select
                    value={comTipoVasilhame}
                    onChange={(e) => setComTipoVasilhame(e.target.value as TipoVasilhame)}
                    className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-bold"
                  >
                    <option value="P13">P13 (13kg)</option>
                    <option value="P20L">Galão 20L</option>
                    <option value="P45">P45 (45kg)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Quantidade *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={comQuantidade}
                    onChange={(e) => setComQuantidade(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {comTipoRegistro === 'COMODATO' ? 'Caução (R$)' : 'Valor Pago (R$)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={comValor}
                    onChange={(e) => setComValor(Number(e.target.value) || 0)}
                    className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50 font-mono font-bold"
                  />
                </div>
              </div>

              {comTipoRegistro === 'COMODATO' && (
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={comMovimentarBase}
                    onChange={(e) => setComMovimentarBase(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  <span>Dar saída física do casco vazio na base agora</span>
                </label>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Observações</label>
                <input
                  type="text"
                  value={comObservacoes}
                  onChange={(e) => setComObservacoes(e.target.value)}
                  placeholder="Ex: Contrato restaurante / validade combinada..."
                  className="w-full p-2 rounded-xl border border-slate-300 bg-slate-50"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalComodatoAberto(false)}
                  className="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoComodato}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                >
                  {salvandoComodato ? 'Salvando...' : 'Salvar Registro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Liquidação / Recebimento de Casco na Base */}
      {modalLiquidarAberto && pendenciaSelecionada && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[#eaecf0] rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 text-emerald-800 font-black text-sm">
                <Warehouse className="w-4 h-4 text-emerald-600" />
                <span>Receber Devolução de Casco na Base</span>
              </div>
              <button
                onClick={() => setModalLiquidarAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs space-y-1">
              <div className="font-bold text-emerald-900">
                Cliente: <span className="font-normal">{pendenciaSelecionada.clienteNome}</span>
              </div>
              <div className="text-emerald-800">
                Tipo: <strong>{pendenciaSelecionada.tipoVasilhame}</strong> | Saldo Pendente:{' '}
                <strong className="text-rose-700">{pendenciaSelecionada.quantidadePendente} un</strong>
              </div>
            </div>

            <form onSubmit={handleLiquidarPendencia} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Quantidade Devolvida Física (unidades):
                </label>
                <input
                  type="number"
                  min="1"
                  max={pendenciaSelecionada.quantidadePendente}
                  value={qtdLiquidar}
                  onChange={(e) =>
                    setQtdLiquidar(
                      Math.min(pendenciaSelecionada.quantidadePendente, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                  className="w-full p-2.5 rounded-lg border border-emerald-300 font-mono font-black text-base text-emerald-900 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Motivo / Observação da Devolução:</label>
                <input
                  type="text"
                  value={motivoLiquidar}
                  onChange={(e) => setMotivoLiquidar(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={imprimirReciboCasco}
                  onChange={(e) => setImprimirReciboCasco(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>🖨️ Imprimir comprovante térmico de devolução do casco</span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalLiquidarAberto(false)}
                  className="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoLiquidacao}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{salvandoLiquidacao ? 'Registrando...' : 'Confirmar Devolução'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Novo Ajuste / Entrada Manual de Vasilhames e Gás */}
      {modalAjusteAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[#eaecf0] rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2 text-emerald-800 font-black text-sm">
                <Warehouse className="w-4 h-4 text-emerald-600" />
                <span>Movimentação / Ajuste de Vasilhames</span>
              </div>
              <button
                onClick={() => setModalAjusteAberto(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSalvarAjuste} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Produto:</label>
                <select
                  value={formProdutoId}
                  onChange={(e) => setFormProdutoId(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 font-bold text-slate-800 bg-white"
                  required
                >
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {rotuloProduto(p)} (Cheios: {p.estoqueCheio} | Vazios: {p.estoqueVazio})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tipo de Movimentação:</label>
                <select
                  value={formTipoMov}
                  onChange={(e) => setFormTipoMov(e.target.value as TipoMovimentacaoEstoque)}
                  className="w-full p-2 rounded-lg border border-slate-300 font-bold text-slate-800 bg-white"
                >
                  <option value="ENTRADA">Entrada de Carga (+Cheios / -Vazios devolvidos)</option>
                  <option value="AJUSTE_MANUAL">Ajuste Manual de Inventário</option>
                  <option value="DEVOLUCAO_AVARIA">Descarte / Vasilhame Avariado (-Cheios / -Vazios)</option>
                </select>
              </div>

              {formTipoMov === 'AJUSTE_MANUAL' && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Direção do Ajuste:</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormOperacaoAjuste('SOMAR')}
                      className={`p-2 rounded-lg border font-bold ${
                        formOperacaoAjuste === 'SOMAR'
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      + Somar ao Saldo
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormOperacaoAjuste('SUBTRAIR')}
                      className={`p-2 rounded-lg border font-bold ${
                        formOperacaoAjuste === 'SUBTRAIR'
                          ? 'bg-rose-50 border-rose-500 text-rose-800'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      - Subtrair do Saldo
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-emerald-800 mb-1">Qtd. Cheios:</label>
                  <input
                    type="number"
                    min="0"
                    value={formQtdCheio}
                    onChange={(e) => setFormQtdCheio(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full p-2 rounded-lg border border-emerald-300 font-mono font-black text-sm text-emerald-900 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-amber-800 mb-1">Qtd. Vazios:</label>
                  <input
                    type="number"
                    min="0"
                    value={formQtdVazio}
                    onChange={(e) => setFormQtdVazio(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full p-2 rounded-lg border border-amber-300 font-mono font-black text-sm text-amber-900 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Motivo / Referência / Observação:</label>
                <input
                  type="text"
                  value={formMotivo}
                  onChange={(e) => setFormMotivo(e.target.value)}
                  placeholder="Ex: Romaneio 4589 / Casco vencido ou amassado..."
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAjusteAberto(false)}
                  className="px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoAjuste}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{salvandoAjuste ? 'Salvando...' : 'Confirmar Registro'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
