import React, { useEffect, useMemo, useState } from 'react';
import { CategoriaContaPagar, ContaPagar } from '../types';
import { formatarMoeda } from '../lib/thermalPrinter';
import { useFeedback } from './FeedbackSystem';
import { TopBarActions } from './TopBarPortal';
import { DataTable, DataTableColumn, RowActionMenu } from './DataTable';
import { Plus, RefreshCw, Trash2, X } from 'lucide-react';

export const ContasPagarModulo: React.FC = () => {
  const { toast, confirmDialog } = useFeedback();

  const [contasPagar, setContasPagar] = useState<ContaPagar[]>([]);
  const [filtroStatusCp, setFiltroStatusCp] = useState<string>('TODAS');
  const [modalNovaCpAberto, setModalNovaCpAberto] = useState(false);
  const [cpDescricao, setCpDescricao] = useState('');
  const [cpCategoria, setCpCategoria] = useState<CategoriaContaPagar>('OUTROS');
  const [cpFornecedor, setCpFornecedor] = useState('');
  const [cpValor, setCpValor] = useState('');
  const [cpVencimento, setCpVencimento] = useState(() => new Date().toISOString().slice(0, 10));
  const [cpObs, setCpObs] = useState('');
  const [salvandoCp, setSalvandoCp] = useState(false);

  const carregarContasPagar = async () => {
    try {
      const res = await fetch('/api/financeiro/contas-pagar');
      if (res.ok) {
        const data = await res.json();
        setContasPagar(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    carregarContasPagar();
  }, []);

  const handleCriarContaPagar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoCp(true);
    try {
      const res = await fetch('/api/financeiro/contas-pagar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          descricao: cpDescricao.trim(),
          categoria: cpCategoria,
          fornecedorNome: cpFornecedor.trim() || undefined,
          valor: Number(cpValor) || 0,
          dataVencimento: cpVencimento,
          observacoes: cpObs.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao cadastrar conta a pagar.');
      setModalNovaCpAberto(false);
      setCpDescricao('');
      setCpFornecedor('');
      setCpValor('');
      setCpObs('');
      toast.sucesso('Conta a pagar registrada!');
      await carregarContasPagar();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setSalvandoCp(false);
    }
  };

  const handlePagarConta = async (conta: ContaPagar) => {
    try {
      const res = await fetch(`/api/financeiro/contas-pagar/${conta.id}/pagar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formaPagamento: 'PIX' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao dar baixa na conta.');
      toast.sucesso(`Conta "${conta.descricao}" marcada como PAGA!`);
      await carregarContasPagar();
    } catch (err: any) {
      toast.erro(err.message);
    }
  };

  const handleExcluirConta = async (id: string) => {
    const ok = await confirmDialog({
      titulo: 'Excluir Título a Pagar?',
      mensagem: 'Deseja excluir esta conta a pagar?',
      textoConfirmar: 'Excluir',
      variante: 'perigo',
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/financeiro/contas-pagar/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Falha ao excluir conta.');
      toast.sucesso('Conta excluída.');
      await carregarContasPagar();
    } catch (err: any) {
      toast.erro(err.message);
    }
  };

  const contasPagarFiltradas = useMemo(() => {
    return contasPagar.filter((c) => filtroStatusCp === 'TODAS' || c.status === filtroStatusCp);
  }, [contasPagar, filtroStatusCp]);

  const totalPendenteCp = contasPagar
    .filter((c) => c.status === 'PENDENTE' || c.status === 'ATRASADA')
    .reduce((acc, c) => acc + (Number(c.valor) || 0), 0);
  const totalAtrasadoCp = contasPagar
    .filter((c) => c.status === 'ATRASADA')
    .reduce((acc, c) => acc + (Number(c.valor) || 0), 0);

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
        <button
          type="button"
          onClick={carregarContasPagar}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition-all cursor-pointer"
          title="Atualizar contas a pagar"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setModalNovaCpAberto(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nova Conta</span>
        </button>
      </TopBarActions>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <span className="text-[11px] font-bold text-slate-500 uppercase">Total em Aberto</span>
          <div className="text-xl font-black text-slate-900">{formatarMoeda(totalPendenteCp)}</div>
        </div>
        <div className="bg-rose-50 p-3.5 rounded-xl border border-rose-200">
          <span className="text-[11px] font-bold text-rose-700 uppercase">Vencidas / Atrasadas</span>
          <div className="text-xl font-black text-rose-700">{formatarMoeda(totalAtrasadoCp)}</div>
        </div>
        <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-200">
          <span className="text-[11px] font-bold text-emerald-700 uppercase">Pagas</span>
          <div className="text-xl font-black text-emerald-700">
            {formatarMoeda(contasPagar.filter((c) => c.status === 'PAGA').reduce((a, c) => a + Number(c.valor || 0), 0))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-sm text-slate-900">Títulos & Despesas a Pagar</h3>
          <div className="flex gap-1 text-xs">
            {['TODAS', 'PENDENTE', 'ATRASADA', 'PAGA'].map((st) => (
              <button
                key={st}
                onClick={() => setFiltroStatusCp(st)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  filtroStatusCp === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {contasPagarFiltradas.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">Nenhuma conta a pagar encontrada.</div>
        ) : (
          <ContasPagarTabela
            rows={contasPagarFiltradas}
            onPagar={handlePagarConta}
            onExcluir={handleExcluirConta}
          />
        )}
      </div>

      {modalNovaCpAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
              <h3 className="font-bold text-sm">Nova Conta a Pagar</h3>
              <button onClick={() => setModalNovaCpAberto(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCriarContaPagar} className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Descrição *</label>
                <input
                  type="text"
                  required
                  value={cpDescricao}
                  onChange={(e) => setCpDescricao(e.target.value)}
                  placeholder="Ex: Aluguel depósito / Conta de energia"
                  className="w-full p-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Categoria</label>
                  <select
                    value={cpCategoria}
                    onChange={(e) => setCpCategoria(e.target.value as CategoriaContaPagar)}
                    className="w-full p-2 rounded-xl border border-slate-300 font-bold"
                  >
                    <option value="FORNECEDOR">Fornecedor</option>
                    <option value="FROTA">Frota / Combustível</option>
                    <option value="ALUGUEL">Aluguel</option>
                    <option value="ENERGIA_AGUA">Energia / Água</option>
                    <option value="FOLHA">Folha / Equipe</option>
                    <option value="MARKETING">Marketing</option>
                    <option value="OUTROS">Outros</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fornecedor / Beneficiário</label>
                  <input
                    type="text"
                    value={cpFornecedor}
                    onChange={(e) => setCpFornecedor(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Valor (R$) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={cpValor}
                    onChange={(e) => setCpValor(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Vencimento *</label>
                  <input
                    type="date"
                    required
                    value={cpVencimento}
                    onChange={(e) => setCpVencimento(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Observações</label>
                <input
                  type="text"
                  value={cpObs}
                  onChange={(e) => setCpObs(e.target.value)}
                  className="w-full p-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setModalNovaCpAberto(false)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" disabled={salvandoCp} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
                  {salvandoCp ? 'Salvando...' : 'Salvar Título'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};


const ContasPagarTabela: React.FC<{
  rows: ContaPagar[];
  onPagar: (cp: ContaPagar) => void;
  onExcluir: (id: string) => void;
}> = ({ rows, onPagar, onExcluir }) => {
  const columns: DataTableColumn<ContaPagar>[] = [
    {
      key: 'vencimento',
      label: 'Vencimento',
      type: 'date',
      getter: (cp) => cp.dataVencimento,
      tdClassName: 'font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap',
      render: (cp) => cp.dataVencimento,
    },
    {
      key: 'descricao',
      label: 'Descrição',
      getter: (cp) => cp.descricao,
      tdClassName: 'font-bold text-slate-900 dark:text-slate-100',
      render: (cp) => cp.descricao,
    },
    {
      key: 'fornecedor',
      label: 'Fornecedor',
      getter: (cp) => cp.fornecedorNome || '',
      tdClassName: 'text-slate-600 dark:text-slate-300',
      render: (cp) => cp.fornecedorNome || '—',
    },
    {
      key: 'categoria',
      label: 'Categoria',
      getter: (cp) => cp.categoria,
      render: (cp) => (
        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-[10px]">
          {cp.categoria}
        </span>
      ),
    },
    {
      key: 'valor',
      label: 'Valor',
      type: 'currency',
      align: 'right',
      getter: (cp) => Number(cp.valor) || 0,
      tdClassName: 'font-mono font-black text-slate-900 dark:text-slate-100 whitespace-nowrap',
      render: (cp) => formatarMoeda(cp.valor),
    },
    {
      key: 'status',
      label: 'Status',
      align: 'center',
      getter: (cp) => cp.status,
      render: (cp) => (
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
            cp.status === 'PAGA'
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : cp.status === 'ATRASADA'
              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
          }`}
        >
          {cp.status}
        </span>
      ),
    },
    {
      key: 'acoes',
      label: 'Ações',
      align: 'right',
      filterable: false,
      exportable: false,
      render: (cp) => (
        <RowActionMenu
          primary={
            cp.status !== 'PAGA'
              ? {
                  label: 'Dar Baixa',
                  onClick: () => onPagar(cp),
                  className:
                    'px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] cursor-pointer',
                }
              : undefined
          }
          items={[
            {
              label: 'Excluir Conta',
              icon: <Trash2 className="w-3.5 h-3.5" />,
              variant: 'danger',
              onClick: () => onExcluir(cp.id),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={(cp) => cp.id}
      exportFilename="contas-a-pagar"
      emptyMessage="Nenhuma conta a pagar encontrada."
    />
  );
};
