import React, { useEffect, useMemo, useState } from 'react';
import { TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS } from './DataTable';
import {
  AlertTriangle,
  BadgePercent,
  Check,
  Copy,
  Globe,
  MessageCircle,
  Percent,
  Plus,
  QrCode,
  Scale,
  Trash2,
} from 'lucide-react';
import { useModules } from '../contexts/TenantContext';
import { normalizarLimitesVenda, normalizarPromocoes, regrasOperacaoDaEmpresa, RegrasOperacaoSistema } from '../lib/operacaoRegras';
import { rotuloProduto } from '../lib/produto';
import { CupomDesconto, LimiteVendaProduto, PeriodoLimiteVenda, Produto, PromocaoComercial, TipoDescontoPromocao } from '../types';
import { useFeedback } from './FeedbackSystem';
import { SegmentedTabs } from './SegmentedTabs';
import { TopBarActions, TopBarTabs } from './TopBarPortal';

interface Props {
  produtos: Produto[];
  podeEditar: boolean;
  busca?: string;
}

interface RegrasForm extends RegrasOperacaoSistema {
  percentualCashback: number;
  diasBloqueioFiado: number;
  minutosAntecedenciaAgenda: number;
  cobrarTaxaEntregaPadrao: number;
  bloquearDespachoAcimaCapacidade: boolean;
  bloquearVendaSemEstoque: boolean;
  exibirProdutosSemEstoque: boolean;
  promocoes: PromocaoComercial[];
  limitesVenda: LimiteVendaProduto[];
  chavePix: string;
  nomeRecebedorPix: string;
  cidadePix: string;
  slug: string;
  webhookWhatsappUrl: string;
  webhookWhatsappToken: string;
}

const PROMO_VAZIA = (): PromocaoComercial => ({
  id: `promo_${Date.now()}`,
  nome: '',
  produtoId: '',
  tipo: 'PERCENTUAL',
  valor: 0,
  quantidadeMinima: 1,
  ativo: true,
});

const LIMITE_VAZIO = (): LimiteVendaProduto => ({
  id: `lim_${Date.now()}`,
  produtoId: '',
  quantidadeMaxima: 1,
  periodo: 'PEDIDO',
});

function lerEmpresaSalva(): { id?: string } | null {
  try {
    const bruto = localStorage.getItem('delivery_auth_empresa');
    return bruto ? JSON.parse(bruto) : null;
  } catch {
    return null;
  }
}

function normalizarSlugTexto(valor: string): string {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function fetchAutenticado(input: string, init: RequestInit = {}) {
  const token = localStorage.getItem('delivery_auth_token');
  const usuarioBruto = localStorage.getItem('delivery_auth_user');
  let userId = '';
  try {
    userId = usuarioBruto ? JSON.parse(usuarioBruto).id || '' : '';
  } catch {
    userId = '';
  }
  const empresaId = lerEmpresaSalva()?.id || '';
  const headers: Record<string, string> = { ...((init.headers as Record<string, string>) || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (empresaId) headers['x-empresa-id'] = empresaId;
  if (userId) headers['x-user-id'] = userId;
  return fetch(input, { ...init, headers });
}

const CUPOM_VAZIO: Partial<CupomDesconto> = {
  codigo: '',
  tipo: 'PERCENTUAL',
  valor: 10,
  pedidoMinimo: 0,
  limiteUsos: null,
  validoAte: null,
  ativo: true,
};

function PainelCupons({ busca }: { busca: string }) {
  const { toast, confirmDialog } = useFeedback();
  const [cupons, setCupons] = useState<CupomDesconto[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [modal, setModal] = useState<Partial<CupomDesconto> | null>(null);
  const [salvando, setSalvando] = useState(false);
  const campo = 'w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white';

  const carregar = async () => {
    setCarregando(true);
    try {
      const res = await fetchAutenticado('/api/cupons');
      const data = await res.json().catch(() => []);
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar cupons.');
      setCupons(Array.isArray(data) ? data : []);
    } catch (e: any) {
      toast.erro(e.message || 'Falha ao carregar cupons.');
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const termo = busca.trim().toLowerCase();
  const visiveis = cupons.filter((cupom) => !termo || cupom.codigo.toLowerCase().includes(termo));

  const salvarCupom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal?.codigo?.trim()) {
      toast.aviso('Informe o código do cupom.');
      return;
    }
    setSalvando(true);
    try {
      const edicao = Boolean(modal.id);
      const res = await fetchAutenticado(edicao ? `/api/cupons/${modal.id}` : '/api/cupons', {
        method: edicao ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...modal,
          codigo: modal.codigo.trim().toUpperCase(),
          valor: Number(modal.valor) || 0,
          pedidoMinimo: Number(modal.pedidoMinimo) || 0,
          limiteUsos: modal.limiteUsos ? Number(modal.limiteUsos) : null,
          validoAte: modal.validoAte || null,
          ativo: modal.ativo !== false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar cupom.');
      setModal(null);
      toast.sucesso('Cupom salvo.');
      await carregar();
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao salvar cupom.');
    } finally {
      setSalvando(false);
    }
  };

  const excluirCupom = async (id: string) => {
    const ok = await confirmDialog({
      titulo: 'Excluir cupom?',
      mensagem: 'Este código deixa de valer no PDV e no catálogo público.',
      textoConfirmar: 'Excluir',
      variante: 'perigo',
    });
    if (!ok) return;
    try {
      const res = await fetchAutenticado(`/api/cupons/${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao excluir cupom.');
      toast.sucesso('Cupom excluído.');
      await carregar();
    } catch (err: any) {
      toast.erro(err.message || 'Falha ao excluir cupom.');
    }
  };

  return (
    <>
      <TopBarActions>
        <button
          type="button"
          onClick={() => setModal({ ...CUPOM_VAZIO })}
          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo Cupom
        </button>
      </TopBarActions>

      <section className="p-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#eaecf0] dark:bg-slate-900/90 space-y-3">
        <div className="flex items-center gap-2">
          <BadgePercent className="w-4 h-4 text-emerald-700" />
          <h3 className="font-black text-slate-900 dark:text-white">Cupons de desconto</h3>
        </div>
        <p className="text-[11px] text-slate-500">
          Códigos usados no PDV e no catálogo público. Percentual ou valor fixo, com pedido mínimo, validade e limite de usos.
        </p>
        {carregando ? (
          <p className="py-6 text-center text-slate-500">Carregando cupons...</p>
        ) : visiveis.length === 0 ? (
          <p className="py-6 text-center text-slate-500">Nenhum cupom cadastrado.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead className={TABLE_THEAD_CLASS}>
                <tr>
                  <th scope="col" className={TABLE_TH_CLASS}>Código</th>
                  <th scope="col" className={TABLE_TH_CLASS}>Desconto</th>
                  <th scope="col" className={TABLE_TH_CLASS}>Pedido mínimo</th>
                  <th scope="col" className={TABLE_TH_CLASS}>Usos</th>
                  <th scope="col" className={TABLE_TH_CLASS}>Validade</th>
                  <th scope="col" className={TABLE_TH_CLASS}>Status</th>
                  <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {visiveis.map((cupom) => (
                  <tr key={cupom.id} className={TABLE_TR_CLASS}>
                    <td className="py-2 px-3 font-black text-slate-900 dark:text-white">{cupom.codigo}</td>
                    <td className="py-2 px-3 tabular-nums">
                      {cupom.tipo === 'PERCENTUAL' ? `${cupom.valor}%` : `R$ ${Number(cupom.valor).toFixed(2)}`}
                    </td>
                    <td className="py-2 px-3 tabular-nums">R$ {Number(cupom.pedidoMinimo || 0).toFixed(2)}</td>
                    <td className="py-2 px-3 tabular-nums">
                      {cupom.usosAtuais || 0}
                      {cupom.limiteUsos ? ` / ${cupom.limiteUsos}` : ''}
                    </td>
                    <td className="py-2 px-3 tabular-nums">{cupom.validoAte ? String(cupom.validoAte).slice(0, 10) : 'Sem prazo'}</td>
                    <td className="py-2 px-3 font-bold">{cupom.ativo ? 'Ativo' : 'Inativo'}</td>
                    <td className="py-2 px-3 text-right">
                      <button type="button" onClick={() => setModal({ ...cupom })} className="px-2 py-1 rounded-lg text-blue-700 font-bold">
                        Editar
                      </button>
                      <button type="button" onClick={() => excluirCupom(cupom.id)} className="p-1 text-rose-600" title="Excluir cupom">
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-900 dark:text-white">
                {modal.id ? `Editar ${modal.codigo}` : 'Novo cupom'}
              </h3>
              <button type="button" onClick={() => setModal(null)} className="text-slate-400 font-black">
                ×
              </button>
            </div>
            <form onSubmit={salvarCupom} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  Código
                  <input
                    value={modal.codigo || ''}
                    onChange={(e) => setModal({ ...modal, codigo: e.target.value.toUpperCase().replace(/\s+/g, '') })}
                    className={`mt-1 ${campo}`}
                  />
                </label>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  Tipo
                  <select
                    value={modal.tipo || 'PERCENTUAL'}
                    onChange={(e) => setModal({ ...modal, tipo: e.target.value as CupomDesconto['tipo'] })}
                    className={`mt-1 ${campo}`}
                  >
                    <option value="PERCENTUAL">Percentual</option>
                    <option value="VALOR_FIXO">Valor fixo (R$)</option>
                  </select>
                </label>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  {modal.tipo === 'VALOR_FIXO' ? 'Valor (R$)' : 'Desconto (%)'}
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={modal.valor ?? ''}
                    onChange={(e) => setModal({ ...modal, valor: Number(e.target.value) || 0 })}
                    className={`mt-1 ${campo}`}
                  />
                </label>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  Pedido mínimo (R$)
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={modal.pedidoMinimo ?? 0}
                    onChange={(e) => setModal({ ...modal, pedidoMinimo: Number(e.target.value) || 0 })}
                    className={`mt-1 ${campo}`}
                  />
                </label>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  Limite de usos
                  <input
                    type="number"
                    min={1}
                    value={modal.limiteUsos ?? ''}
                    onChange={(e) => setModal({ ...modal, limiteUsos: e.target.value ? Number(e.target.value) : null })}
                    placeholder="Ilimitado"
                    className={`mt-1 ${campo}`}
                  />
                </label>
                <label className="font-bold text-slate-600 dark:text-slate-300">
                  Válido até
                  <input
                    type="date"
                    value={modal.validoAte ? String(modal.validoAte).slice(0, 10) : ''}
                    onChange={(e) => setModal({ ...modal, validoAte: e.target.value || null })}
                    className={`mt-1 ${campo}`}
                  />
                </label>
              </div>
              <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={modal.ativo !== false}
                  onChange={(e) => setModal({ ...modal, ativo: e.target.checked })}
                />
                Cupom ativo
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModal(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold">
                  Cancelar
                </button>
                <button type="submit" disabled={salvando} className="px-5 py-2 rounded-xl bg-emerald-600 text-white font-black disabled:opacity-60">
                  {salvando ? 'Salvando...' : 'Salvar cupom'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export const RegrasNegocioCadastro: React.FC<Props> = ({ produtos, podeEditar, busca = '' }) => {
  const { empresa, refreshTenantContext } = useModules();
  const { toast } = useFeedback();

  const montarEstadoInicial = (): RegrasForm => {
    const cfg = empresa?.configuracoes;
    const op = regrasOperacaoDaEmpresa(empresa);
    return {
      ...op,
      percentualCashback: cfg?.percentualCashback ?? 0,
      diasBloqueioFiado: cfg?.diasBloqueioFiado ?? 30,
      minutosAntecedenciaAgenda: cfg?.minutosAntecedenciaAgenda ?? 40,
      cobrarTaxaEntregaPadrao: cfg?.cobrarTaxaEntregaPadrao ?? 5,
      bloquearDespachoAcimaCapacidade: Boolean(cfg?.bloquearDespachoAcimaCapacidade),
      bloquearVendaSemEstoque: cfg?.bloquearVendaSemEstoque !== false,
      exibirProdutosSemEstoque: cfg?.exibirProdutosSemEstoque !== false,
      promocoes: normalizarPromocoes(cfg?.promocoes),
      limitesVenda: normalizarLimitesVenda(cfg?.limitesVenda),
      chavePix: empresa?.chavePix || '',
      nomeRecebedorPix: empresa?.nomeRecebedorPix || empresa?.nomeFantasia || '',
      cidadePix: empresa?.cidadePix || empresa?.cidade || '',
      slug: empresa?.slug || normalizarSlugTexto(empresa?.nomeFantasia || ''),
      webhookWhatsappUrl: empresa?.webhookWhatsappUrl || '',
      webhookWhatsappToken: empresa?.webhookWhatsappToken || '',
    };
  };

  const [form, setForm] = useState<RegrasForm>(montarEstadoInicial);
  const [snapshotSalvo, setSnapshotSalvo] = useState<string>(() => JSON.stringify(montarEstadoInicial()));
  const [aba, setAba] = useState<'operacao' | 'promocoes' | 'cupons' | 'limites' | 'canais'>('operacao');
  const [promo, setPromo] = useState<PromocaoComercial>(PROMO_VAZIA);
  const [limite, setLimite] = useState<LimiteVendaProduto>(LIMITE_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [copiadoSlug, setCopiadoSlug] = useState(false);

  useEffect(() => {
    const inicial = montarEstadoInicial();
    setForm(inicial);
    setSnapshotSalvo(JSON.stringify(inicial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    empresa?.id,
    empresa?.configuracoes,
    empresa?.chavePix,
    empresa?.nomeRecebedorPix,
    empresa?.cidadePix,
    empresa?.slug,
    empresa?.webhookWhatsappUrl,
    empresa?.webhookWhatsappToken,
  ]);

  const alteracoesNaoSalvas = useMemo(
    () => JSON.stringify(form) !== snapshotSalvo,
    [form, snapshotSalvo]
  );

  useEffect(() => {
    if (!alteracoesNaoSalvas) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [alteracoesNaoSalvas]);

  const nomeProduto = (id: string) => rotuloProduto(produtos.find((p) => p.id === id), 'Produto removido');
  const termo = busca.trim().toLowerCase();
  const promocoesVisiveis = useMemo(
    () =>
      form.promocoes.filter((item) => {
        if (!termo) return true;
        return item.nome.toLowerCase().includes(termo) || nomeProduto(item.produtoId).toLowerCase().includes(termo);
      }),
    [form.promocoes, termo, produtos]
  );
  const limitesVisiveis = useMemo(
    () =>
      form.limitesVenda.filter((item) => {
        if (!termo) return true;
        return nomeProduto(item.produtoId).toLowerCase().includes(termo);
      }),
    [form.limitesVenda, termo, produtos]
  );

  const urlCatalogoPublico =
    typeof window !== 'undefined' && form.slug
      ? `${window.location.origin}/${form.slug}`
      : `/${form.slug || empresa?.id || ''}`;

  const copiarUrlCatalogo = async () => {
    try {
      await navigator.clipboard.writeText(urlCatalogoPublico);
      setCopiadoSlug(true);
      toast.sucesso('URL do Catálogo Público copiada!');
      setTimeout(() => setCopiadoSlug(false), 2000);
    } catch {
      toast.info(`URL: ${urlCatalogoPublico}`);
    }
  };

  const salvar = async (proximo: RegrasForm) => {
    if (!empresa?.id) return;
    if (!podeEditar) {
      toast.aviso('Somente o administrador grava regras de negócio.');
      return;
    }
    const slugLimpo = normalizarSlugTexto(proximo.slug);
    const payloadProximo: RegrasForm = { ...proximo, slug: slugLimpo };
    setSalvando(true);
    try {
      const res = await fetchAutenticado(`/api/empresas/${empresa.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: slugLimpo || undefined,
          chavePix: proximo.chavePix.trim() || undefined,
          nomeRecebedorPix: proximo.nomeRecebedorPix.trim() || undefined,
          cidadePix: proximo.cidadePix.trim() || undefined,
          webhookWhatsappUrl: proximo.webhookWhatsappUrl.trim() || undefined,
          webhookWhatsappToken: proximo.webhookWhatsappToken.trim() || undefined,
          configuracoes: {
            percentualCashback: Math.max(0, Number(proximo.percentualCashback) || 0),
            diasBloqueioFiado: Math.max(0, Number(proximo.diasBloqueioFiado) || 0),
            minutosAntecedenciaAgenda: Math.max(0, Number(proximo.minutosAntecedenciaAgenda) || 0),
            cobrarTaxaEntregaPadrao: Math.max(0, Number(proximo.cobrarTaxaEntregaPadrao) || 0),
            bloquearDespachoAcimaCapacidade: Boolean(proximo.bloquearDespachoAcimaCapacidade),
            bloquearVendaSemEstoque: Boolean(proximo.bloquearVendaSemEstoque),
            exibirProdutosSemEstoque: Boolean(proximo.exibirProdutosSemEstoque),
            aberturaCaixaBalcaoNoPdv: proximo.aberturaCaixaBalcaoNoPdv,
            turnoEntregadorNoPdvDelivery: proximo.turnoEntregadorNoPdvDelivery,
            fechamentoTurnoComEmRota: proximo.fechamentoTurnoComEmRota,
            alertarTurnosAbertosNoFechamentoBalcao: Boolean(proximo.alertarTurnosAbertosNoFechamentoBalcao),
            conferenciaCegaNoFechamento: Boolean(proximo.conferenciaCegaNoFechamento),
            exigirJustificativaDivergencia: Boolean(proximo.exigirJustificativaDivergencia),
            permitirBaixaEntregaNoHub: Boolean(proximo.permitirBaixaEntregaNoHub),
            permitirDespachoDiretoNoPdv: Boolean(proximo.permitirDespachoDiretoNoPdv),
            exigirComprovanteEntrega: Boolean(proximo.exigirComprovanteEntrega),
            exigirCascoOuValeNaRecarga: Boolean(proximo.exigirCascoOuValeNaRecarga),
            modalidadePadraoPdv: proximo.modalidadePadraoPdv,
            impressaoAutomaticaPdv: Boolean(proximo.impressaoAutomaticaPdv),
            exigirTelefoneCliente: Boolean(proximo.exigirTelefoneCliente),
            exigirEnderecoDelivery: Boolean(proximo.exigirEnderecoDelivery),
            gerarCodigoProdutoAutomatico: Boolean(proximo.gerarCodigoProdutoAutomatico),
            permitirIniciarOpSemInsumo: proximo.permitirIniciarOpSemInsumo,
            baixarInsumosAoConcluirOp: Boolean(proximo.baixarInsumosAoConcluirOp),
            gerarOpAutomaticaSemEstoque: Boolean(proximo.gerarOpAutomaticaSemEstoque),
            modoQtdOpAutomatica: proximo.modoQtdOpAutomatica,
            loteMinimoOpAutomatica: Math.max(1, Number(proximo.loteMinimoOpAutomatica) || 1),
            diasHistoricoConsumoOp: Math.max(1, Math.round(Number(proximo.diasHistoricoConsumoOp) || 30)),
            diasCoberturaConsumoOp: Math.max(1, Math.round(Number(proximo.diasCoberturaConsumoOp) || 3)),
            promocoes: normalizarPromocoes(proximo.promocoes),
            limitesVenda: normalizarLimitesVenda(proximo.limitesVenda),
          },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Não foi possível salvar as regras.');
      }
      setForm(payloadProximo);
      setSnapshotSalvo(JSON.stringify(payloadProximo));
      await refreshTenantContext();
      toast.sucesso('Regras de negócio e integrações salvas!');
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao salvar regras.');
    } finally {
      setSalvando(false);
    }
  };

  const incluirPromocao = () => {
    if (!promo.nome.trim() || !promo.produtoId) {
      toast.aviso('Informe o nome da promoção e o produto.');
      return;
    }
    if (promo.inicio && promo.fim && promo.inicio > promo.fim) {
      toast.aviso('A data de início da promoção não pode ser posterior à data de fim.');
      return;
    }
    const lista = form.promocoes.some((item) => item.id === promo.id)
      ? form.promocoes.map((item) => (item.id === promo.id ? { ...promo, nome: promo.nome.trim() } : item))
      : [...form.promocoes, { ...promo, nome: promo.nome.trim() }];
    setForm({ ...form, promocoes: lista });
    setPromo(PROMO_VAZIA());
  };

  const incluirLimite = () => {
    if (!limite.produtoId || limite.quantidadeMaxima <= 0) {
      toast.aviso('Informe o produto e uma quantidade máxima maior que zero.');
      return;
    }
    const lista = form.limitesVenda.some((item) => item.id === limite.id)
      ? form.limitesVenda.map((item) => (item.id === limite.id ? limite : item))
      : [...form.limitesVenda, limite];
    setForm({ ...form, limitesVenda: lista });
    setLimite(LIMITE_VAZIO());
  };

  const campo = 'w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white';

  return (
    <div className="space-y-3 text-xs">
      {alteracoesNaoSalvas && podeEditar && (
        <div className="sticky top-2 z-20 p-2.5 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Você tem alterações não salvas nas regras da empresa.</span>
          </div>
          <button
            type="button"
            onClick={() => salvar(form)}
            disabled={salvando}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-black cursor-pointer disabled:opacity-50"
          >
            {salvando ? 'Salvando...' : 'Salvar agora'}
          </button>
        </div>
      )}

      <TopBarTabs>
        <SegmentedTabs
          tabs={[
            { id: 'operacao', label: 'Operação' },
            { id: 'promocoes', label: 'Promoções', badge: form.promocoes.length },
            { id: 'cupons', label: 'Cupons' },
            { id: 'limites', label: 'Limites' },
            { id: 'canais', label: 'PIX e Canais' },
          ]}
          activeTab={aba}
          onChange={setAba}
          variant="topbar"
          size="sm"
        />
      </TopBarTabs>

      {aba === 'operacao' && (
      <section className="p-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#eaecf0] dark:bg-slate-900/90 space-y-3">
        <div className="flex items-center gap-2">
          <Percent className="w-4 h-4 text-blue-700" />
          <h3 className="font-black text-slate-900 dark:text-white">Operação, Cashback, Taxas e Estoque</h3>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <label className="font-bold text-slate-600 dark:text-slate-300">
            Cashback (%)
            <input
              type="number"
              min={0}
              step="0.5"
              disabled={!podeEditar}
              value={form.percentualCashback}
              onChange={(e) => setForm({ ...form, percentualCashback: Number(e.target.value) })}
              className={`mt-1 ${campo}`}
            />
          </label>
          <label className="font-bold text-slate-600 dark:text-slate-300">
            Bloqueio do fiado (dias)
            <input
              type="number"
              min={0}
              disabled={!podeEditar}
              value={form.diasBloqueioFiado}
              onChange={(e) => setForm({ ...form, diasBloqueioFiado: Number(e.target.value) })}
              className={`mt-1 ${campo}`}
            />
          </label>
          <label className="font-bold text-slate-600 dark:text-slate-300">
            Antecedência da agenda (min)
            <input
              type="number"
              min={0}
              disabled={!podeEditar}
              value={form.minutosAntecedenciaAgenda}
              onChange={(e) => setForm({ ...form, minutosAntecedenciaAgenda: Number(e.target.value) })}
              className={`mt-1 ${campo}`}
            />
          </label>
          <label className="font-bold text-slate-600 dark:text-slate-300">
            Taxa entrega padrão (R$)
            <input
              type="number"
              min={0}
              step="0.5"
              disabled={!podeEditar}
              value={form.cobrarTaxaEntregaPadrao}
              onChange={(e) => setForm({ ...form, cobrarTaxaEntregaPadrao: Number(e.target.value) })}
              className={`mt-1 ${campo}`}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1">
          <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={!podeEditar}
              checked={form.bloquearDespachoAcimaCapacidade}
              onChange={(e) => setForm({ ...form, bloquearDespachoAcimaCapacidade: e.target.checked })}
            />
            Bloquear despacho acima da capacidade do veículo
          </label>
          <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              disabled={!podeEditar}
              checked={form.bloquearVendaSemEstoque}
              onChange={(e) => setForm({ ...form, bloquearVendaSemEstoque: e.target.checked })}
            />
            Bloquear venda sem estoque disponível
          </label>
          <label className="font-bold text-slate-700 dark:text-slate-300 flex items-start gap-2 cursor-pointer max-w-md">
            <input
              type="checkbox"
              disabled={!podeEditar}
              className="mt-0.5"
              checked={form.exibirProdutosSemEstoque}
              onChange={(e) => setForm({ ...form, exibirProdutosSemEstoque: e.target.checked })}
            />
            <span>
              Exibir na loja produtos sem estoque
              <span className="block font-medium text-slate-500 dark:text-slate-400 mt-0.5 text-[11px]">
                Se desmarcado, o PDV oculta itens com saldo cheio zerado. Itens sem estoque continuam bloqueados para venda quando a regra acima estiver ativa.
              </span>
            </span>
          </label>
        </div>
        <p className="text-[11px] text-slate-500">
          Cashback zero não credita saldo. Taxa padrão é usada ao auto-cadastrar bairros ou quando o bairro não estiver listado.
        </p>

        {/* Presets rápidos de operação */}
        <div className="pt-2 border-t border-slate-300/70 dark:border-slate-700 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-black text-slate-900 dark:text-white">Perfis Rápidos de Operação (Jeito de Uso)</h4>
              <p className="text-[11px] text-slate-500">
                Aplique um modelo pronto e ajuste os detalhes abaixo antes de salvar.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={!podeEditar}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    modalidadePadraoPdv: 'ENTREGA',
                    aberturaCaixaBalcaoNoPdv: 'OPCIONAL',
                    turnoEntregadorNoPdvDelivery: 'AVISAR_CONFIRMAR',
                    fechamentoTurnoComEmRota: 'BLOQUEAR',
                    alertarTurnosAbertosNoFechamentoBalcao: true,
                    conferenciaCegaNoFechamento: true,
                    exigirJustificativaDivergencia: true,
                    permitirBaixaEntregaNoHub: true,
                    permitirDespachoDiretoNoPdv: true,
                    exigirCascoOuValeNaRecarga: true,
                    exigirComprovanteEntrega: false,
                    exigirTelefoneCliente: true,
                    exigirEnderecoDelivery: true,
                    gerarCodigoProdutoAutomatico: true,
                  }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                Distribuidora Gás / Água
              </button>
              <button
                type="button"
                disabled={!podeEditar}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    modalidadePadraoPdv: 'ENTREGA',
                    aberturaCaixaBalcaoNoPdv: 'AVISAR',
                    turnoEntregadorNoPdvDelivery: 'AVISAR_CONFIRMAR',
                    fechamentoTurnoComEmRota: 'BLOQUEAR',
                    exigirCascoOuValeNaRecarga: false,
                    permitirIniciarOpSemInsumo: 'PERMITIR_COM_AVISO',
                    baixarInsumosAoConcluirOp: true,
                    gerarOpAutomaticaSemEstoque: true,
                    bloquearVendaSemEstoque: false,
                    exigirTelefoneCliente: true,
                    exigirEnderecoDelivery: true,
                  }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                Produção / Encomenda
              </button>
              <button
                type="button"
                disabled={!podeEditar}
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    modalidadePadraoPdv: 'BALCAO',
                    aberturaCaixaBalcaoNoPdv: 'AVISAR',
                    turnoEntregadorNoPdvDelivery: 'LIVRE',
                    fechamentoTurnoComEmRota: 'PERMITIR_COM_CONFIRMACAO',
                    exigirCascoOuValeNaRecarga: false,
                    exigirComprovanteEntrega: false,
                    impressaoAutomaticaPdv: true,
                    exigirTelefoneCliente: false,
                    exigirEnderecoDelivery: false,
                  }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                Balcão / Conveniência Rápida
              </button>
            </div>
          </div>
        </div>

        {/* Caixa, Turnos & Fechamento */}
        <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
          <h4 className="font-black text-slate-900 dark:text-white">1. Caixa, Turnos e Fechamento do Dia</h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Caixa de Balcão ao vender no PDV
              <select
                disabled={!podeEditar}
                value={form.aberturaCaixaBalcaoNoPdv}
                onChange={(e) => setForm({ ...form, aberturaCaixaBalcaoNoPdv: e.target.value as any })}
                className={`mt-1 ${campo}`}
              >
                <option value="OPCIONAL">Opcional (não exige abrir)</option>
                <option value="AVISAR">Exibir aviso se fechado</option>
                <option value="EXIGIR">Exigir Caixa de Balcão aberto</option>
              </select>
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Turno de entregador ao emitir Delivery
              <select
                disabled={!podeEditar}
                value={form.turnoEntregadorNoPdvDelivery}
                onChange={(e) => setForm({ ...form, turnoEntregadorNoPdvDelivery: e.target.value as any })}
                className={`mt-1 ${campo}`}
              >
                <option value="LIVRE">Livre (não avisa)</option>
                <option value="AVISAR_CONFIRMAR">Avisar e pedir confirmação</option>
                <option value="BLOQUEAR">Bloquear emissão sem turno aberto</option>
              </select>
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Fechamento de turno com pedido EM ROTA
              <select
                disabled={!podeEditar}
                value={form.fechamentoTurnoComEmRota}
                onChange={(e) => setForm({ ...form, fechamentoTurnoComEmRota: e.target.value as any })}
                className={`mt-1 ${campo}`}
              >
                <option value="BLOQUEAR">Bloquear até dar baixa ou devolver</option>
                <option value="PERMITIR_COM_CONFIRMACAO">Permitir mediante confirmação</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-5 pt-1">
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.alertarTurnosAbertosNoFechamentoBalcao}
                onChange={(e) => setForm({ ...form, alertarTurnosAbertosNoFechamentoBalcao: e.target.checked })}
              />
              Alertar ao fechar Caixa de Balcão se houver turnos abertos
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.conferenciaCegaNoFechamento}
                onChange={(e) => setForm({ ...form, conferenciaCegaNoFechamento: e.target.checked })}
              />
              Conferência cega no fechamento de caixa
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.exigirJustificativaDivergencia}
                onChange={(e) => setForm({ ...form, exigirJustificativaDivergencia: e.target.checked })}
              />
              Exigir justificativa em divergência de valores/cascos
            </label>
          </div>
        </div>

        {/* Entregas, Despacho & Vasilhames */}
        <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
          <h4 className="font-black text-slate-900 dark:text-white">2. Entregas, Despacho e Vasilhames</h4>
          <div className="flex flex-wrap gap-5">
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.permitirBaixaEntregaNoHub}
                onChange={(e) => setForm({ ...form, permitirBaixaEntregaNoHub: e.target.checked })}
              />
              Permitir baixar entregas pelo Hub/Kanban (desmarque para exigir somente App do Entregador)
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.permitirDespachoDiretoNoPdv}
                onChange={(e) => setForm({ ...form, permitirDespachoDiretoNoPdv: e.target.checked })}
              />
              Permitir despacho direto para entregador ao gravar no PDV
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.exigirComprovanteEntrega}
                onChange={(e) => setForm({ ...form, exigirComprovanteEntrega: e.target.checked })}
              />
              Exigir foto ou assinatura (POD) para concluir entrega no App
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.exigirCascoOuValeNaRecarga}
                onChange={(e) => setForm({ ...form, exigirCascoOuValeNaRecarga: e.target.checked })}
              />
              Exigir devolução de casco vazio ou vale-casco na entrega de recarga
            </label>
          </div>
        </div>

        {/* PDV, Cadastros & Produção */}
        <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
          <h4 className="font-black text-slate-900 dark:text-white">3. PDV, Formato de Cadastros e Ordem de Produção</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Modalidade padrão ao abrir o PDV
              <select
                disabled={!podeEditar}
                value={form.modalidadePadraoPdv}
                onChange={(e) => setForm({ ...form, modalidadePadraoPdv: e.target.value as any })}
                className={`mt-1 ${campo}`}
              >
                <option value="ENTREGA">Delivery (Entrega Imediata)</option>
                <option value="BALCAO">Balcão (Retirada Presencial)</option>
              </select>
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Início de Ordem de Produção sem insumo suficiente
              <select
                disabled={!podeEditar}
                value={form.permitirIniciarOpSemInsumo}
                onChange={(e) => setForm({ ...form, permitirIniciarOpSemInsumo: e.target.value as any })}
                className={`mt-1 ${campo}`}
              >
                <option value="PERMITIR_COM_AVISO">Exibir aviso MRP e permitir iniciar</option>
                <option value="BLOQUEAR">Bloquear início da OP se faltar insumo</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Cálculo da Qtd na OP Automática
              <select
                disabled={!podeEditar}
                value={form.modoQtdOpAutomatica}
                onChange={(e) => setForm({ ...form, modoQtdOpAutomatica: e.target.value as any })}
                className={`mt-1 ${campo}`}
              >
                <option value="FALTANTE_PEDIDO">Diferença faltante do pedido</option>
                <option value="TOTAL_PEDIDO">Total vendido no pedido</option>
                <option value="LOTE_MINIMO">Lote mínimo informado</option>
                <option value="CONSUMO_MEDIO">Reposição por consumo médio</option>
              </select>
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Lote mínimo OP automática
              <input
                type="number"
                min={1}
                step="1"
                disabled={!podeEditar}
                value={form.loteMinimoOpAutomatica}
                onChange={(e) => setForm({ ...form, loteMinimoOpAutomatica: Math.max(1, Number(e.target.value) || 1) })}
                className={`mt-1 ${campo}`}
              />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Janela consumo médio (dias)
              <input
                type="number"
                min={1}
                step="1"
                disabled={!podeEditar}
                value={form.diasHistoricoConsumoOp}
                onChange={(e) => setForm({ ...form, diasHistoricoConsumoOp: Math.max(1, Number(e.target.value) || 30) })}
                className={`mt-1 ${campo}`}
              />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Cobertura desejada (dias)
              <input
                type="number"
                min={1}
                step="1"
                disabled={!podeEditar}
                value={form.diasCoberturaConsumoOp}
                onChange={(e) => setForm({ ...form, diasCoberturaConsumoOp: Math.max(1, Number(e.target.value) || 3) })}
                className={`mt-1 ${campo}`}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-5 pt-1">
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.impressaoAutomaticaPdv}
                onChange={(e) => setForm({ ...form, impressaoAutomaticaPdv: e.target.checked })}
              />
              Marcar impressão térmica automática ao gravar pedido no PDV
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.exigirTelefoneCliente}
                onChange={(e) => setForm({ ...form, exigirTelefoneCliente: e.target.checked })}
              />
              Exigir telefone/WhatsApp no cadastro rápido de cliente
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.exigirEnderecoDelivery}
                onChange={(e) => setForm({ ...form, exigirEnderecoDelivery: e.target.checked })}
              />
              Exigir endereço completo para pedidos Delivery
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.gerarCodigoProdutoAutomatico}
                onChange={(e) => setForm({ ...form, gerarCodigoProdutoAutomatico: e.target.checked })}
              />
              Gerar código automático para produtos sem SKU informado
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.gerarOpAutomaticaSemEstoque}
                onChange={(e) => setForm({ ...form, gerarOpAutomaticaSemEstoque: e.target.checked })}
              />
              Permitir geração automática de OP ao vender item sob encomenda
            </label>
            <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!podeEditar}
                checked={form.baixarInsumosAoConcluirOp}
                onChange={(e) => setForm({ ...form, baixarInsumosAoConcluirOp: e.target.checked })}
              />
              Baixar insumos do estoque automaticamente ao concluir OP
            </label>
          </div>
        </div>
      </section>
      )}

      {aba === 'canais' && (
      <section className="p-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#eaecf0] dark:bg-slate-900/90 space-y-3">
        <div className="flex items-center gap-2">
          <QrCode className="w-4 h-4 text-emerald-700" />
          <h3 className="font-black text-slate-900 dark:text-white">PIX, Catálogo Web Público e WhatsApp Automático</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <label className="font-bold text-slate-600 dark:text-slate-300">
            Chave PIX (CPF, CNPJ, Email, Tel ou Aleatória)
            <input
              type="text"
              disabled={!podeEditar}
              value={form.chavePix}
              onChange={(e) => setForm({ ...form, chavePix: e.target.value })}
              placeholder="Ex: 11999998888 ou CNPJ"
              className={`mt-1 ${campo}`}
            />
          </label>
          <label className="font-bold text-slate-600 dark:text-slate-300">
            Nome do Recebedor PIX (até 25 chars)
            <input
              type="text"
              maxLength={25}
              disabled={!podeEditar}
              value={form.nomeRecebedorPix}
              onChange={(e) => setForm({ ...form, nomeRecebedorPix: e.target.value })}
              placeholder="Nome fantasia no comprovante"
              className={`mt-1 ${campo}`}
            />
          </label>
          <label className="font-bold text-slate-600 dark:text-slate-300">
            Cidade PIX (até 15 chars)
            <input
              type="text"
              maxLength={15}
              disabled={!podeEditar}
              value={form.cidadePix}
              onChange={(e) => setForm({ ...form, cidadePix: e.target.value })}
              placeholder="Ex: SAO PAULO"
              className={`mt-1 ${campo}`}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 pt-1">
          <div>
            <label className="font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-blue-600" />
              Slug do Catálogo Web Público (Autoatendimento)
            </label>
            <div className="flex items-center gap-1.5 mt-1">
              <input
                type="text"
                disabled={!podeEditar}
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: normalizarSlugTexto(e.target.value) })}
                placeholder="ex: gas-central"
                className={campo}
              />
              <button
                type="button"
                onClick={copiarUrlCatalogo}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold shrink-0 cursor-pointer"
                title="Copiar link público do catálogo"
              >
                {copiadoSlug ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiadoSlug ? 'Copiado' : 'Copiar URL'}</span>
              </button>
            </div>
            <p className="text-[10px] text-slate-500 mt-1 font-mono truncate">{urlCatalogoPublico}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="font-bold text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                Webhook WhatsApp (URL)
              </span>
              <input
                type="url"
                disabled={!podeEditar}
                value={form.webhookWhatsappUrl}
                onChange={(e) => setForm({ ...form, webhookWhatsappUrl: e.target.value })}
                placeholder="https://api.seugateway.com/send"
                className={`mt-1 ${campo}`}
              />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Token Webhook WhatsApp
              <input
                type="password"
                disabled={!podeEditar}
                value={form.webhookWhatsappToken}
                onChange={(e) => setForm({ ...form, webhookWhatsappToken: e.target.value })}
                placeholder="Bearer token opcional"
                className={`mt-1 ${campo}`}
              />
            </label>
          </div>
        </div>
      </section>
      )}

      {aba === 'promocoes' && (
      <section className="p-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#eaecf0] dark:bg-slate-900/90 space-y-3">
        <div className="flex items-center gap-2">
          <BadgePercent className="w-4 h-4 text-emerald-700" />
          <h3 className="font-black text-slate-900 dark:text-white">Promoções</h3>
        </div>
        {podeEditar && (
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-2 items-end">
            <label className="font-bold text-slate-600 dark:text-slate-300 lg:col-span-2">
              Nome
              <input value={promo.nome} onChange={(e) => setPromo({ ...promo, nome: e.target.value })} className={`mt-1 ${campo}`} />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300 lg:col-span-2">
              Produto
              <select
                value={promo.produtoId}
                onChange={(e) => setPromo({ ...promo, produtoId: e.target.value })}
                className={`mt-1 ${campo}`}
              >
                <option value="">Selecione</option>
                {produtos.map((produto) => (
                  <option key={produto.id} value={produto.id}>
                    {rotuloProduto(produto)}
                  </option>
                ))}
              </select>
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Tipo
              <select
                value={promo.tipo}
                onChange={(e) => setPromo({ ...promo, tipo: e.target.value as TipoDescontoPromocao })}
                className={`mt-1 ${campo}`}
              >
                <option value="PERCENTUAL">Percentual</option>
                <option value="VALOR">Valor (R$)</option>
              </select>
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Desconto
              <input
                type="number"
                min={0}
                step="0.01"
                value={promo.valor}
                onChange={(e) => setPromo({ ...promo, valor: Number(e.target.value) })}
                className={`mt-1 ${campo}`}
              />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Qtd. mínima
              <input
                type="number"
                min={1}
                value={promo.quantidadeMinima}
                onChange={(e) => setPromo({ ...promo, quantidadeMinima: Number(e.target.value) })}
                className={`mt-1 ${campo}`}
              />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Início
              <input type="date" value={promo.inicio || ''} onChange={(e) => setPromo({ ...promo, inicio: e.target.value || undefined })} className={`mt-1 ${campo}`} />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Fim
              <input type="date" value={promo.fim || ''} onChange={(e) => setPromo({ ...promo, fim: e.target.value || undefined })} className={`mt-1 ${campo}`} />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300 flex items-center gap-2 pb-2">
              <input type="checkbox" checked={promo.ativo} onChange={(e) => setPromo({ ...promo, ativo: e.target.checked })} />
              Ativa
            </label>
            <button type="button" onClick={incluirPromocao} className="px-3 py-2 rounded-xl bg-emerald-700 text-white font-black">
              {form.promocoes.some((item) => item.id === promo.id) ? 'Atualizar' : 'Incluir'}
            </button>
          </div>
        )}
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {promocoesVisiveis.length === 0 && <li className="py-3 text-slate-500">Nenhuma promoção cadastrada.</li>}
          {promocoesVisiveis.map((item) => (
            <li key={item.id} className="py-2 flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {item.nome} {!item.ativo && <span className="text-slate-400">(inativa)</span>}
                </p>
                <p className="text-slate-500">
                  {nomeProduto(item.produtoId)} · {item.tipo === 'PERCENTUAL' ? `${item.valor}%` : `R$ ${item.valor.toFixed(2)}`} · mín. {item.quantidadeMinima}
                  {item.inicio || item.fim ? ` · ${item.inicio || '…'} a ${item.fim || '…'}` : ''}
                </p>
              </div>
              {podeEditar && (
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setPromo(item)} className="px-2 py-1 rounded-lg text-blue-700 font-bold">
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, promocoes: form.promocoes.filter((atual) => atual.id !== item.id) })}
                    className="p-1 text-rose-600"
                    title="Remover promoção"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-slate-500">A promoção passa a valer no PDV e no catálogo depois de salvar as regras.</p>
      </section>
      )}

      {aba === 'cupons' && <PainelCupons busca={busca} />}

      {aba === 'limites' && (
      <section className="p-3 rounded-2xl border border-slate-300 dark:border-slate-800 bg-[#eaecf0] dark:bg-slate-900/90 space-y-3">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-amber-700" />
          <h3 className="font-black text-slate-900 dark:text-white">Limite de venda por cliente</h3>
        </div>
        {podeEditar && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 items-end">
            <label className="font-bold text-slate-600 dark:text-slate-300 lg:col-span-2">
              Produto
              <select value={limite.produtoId} onChange={(e) => setLimite({ ...limite, produtoId: e.target.value })} className={`mt-1 ${campo}`}>
                <option value="">Selecione</option>
                {produtos.map((produto) => (
                  <option key={produto.id} value={produto.id}>
                    {rotuloProduto(produto)}
                  </option>
                ))}
              </select>
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Quantidade máxima
              <input
                type="number"
                min={1}
                value={limite.quantidadeMaxima}
                onChange={(e) => setLimite({ ...limite, quantidadeMaxima: Number(e.target.value) })}
                className={`mt-1 ${campo}`}
              />
            </label>
            <label className="font-bold text-slate-600 dark:text-slate-300">
              Período
              <select
                value={limite.periodo}
                onChange={(e) => setLimite({ ...limite, periodo: e.target.value as PeriodoLimiteVenda })}
                className={`mt-1 ${campo}`}
              >
                <option value="PEDIDO">Por pedido</option>
                <option value="DIA">Por dia</option>
              </select>
            </label>
            <button type="button" onClick={incluirLimite} className="px-3 py-2 rounded-xl bg-amber-600 text-slate-950 font-black">
              {form.limitesVenda.some((item) => item.id === limite.id) ? 'Atualizar' : 'Incluir'}
            </button>
          </div>
        )}
        <ul className="divide-y divide-slate-200 dark:divide-slate-800">
          {limitesVisiveis.length === 0 && <li className="py-3 text-slate-500">Nenhum limite cadastrado.</li>}
          {limitesVisiveis.map((item) => (
            <li key={item.id} className="py-2 flex items-center justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">{nomeProduto(item.produtoId)}</p>
                <p className="text-slate-500">
                  Até {item.quantidadeMaxima} {item.periodo === 'DIA' ? 'por cliente no dia' : 'por pedido'}
                </p>
              </div>
              {podeEditar && (
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setLimite(item)} className="px-2 py-1 rounded-lg text-blue-700 font-bold">
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, limitesVenda: form.limitesVenda.filter((atual) => atual.id !== item.id) })}
                    className="p-1 text-rose-600"
                    title="Remover limite"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      )}

      {podeEditar && aba !== 'cupons' && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => salvar(form)}
            disabled={salvando || !empresa?.id}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white font-black disabled:opacity-50 cursor-pointer"
          >
            {salvando ? 'Salvando...' : 'Salvar regras'}
          </button>
        </div>
      )}
    </div>
  );
};
