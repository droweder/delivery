import React, { useEffect, useMemo, useState } from 'react';
import { Cliente, Empresa, FormaPagamento, Pedido, RecebimentoFiado, Usuario } from '../types';
import { formatarDataHora, formatarMoeda, imprimirReciboQuitacaoFiado } from '../lib/thermalPrinter';
import { diasDividaFiado, faixaFiado } from '../lib/operacaoRegras';
import { useFeedback } from './FeedbackSystem';
import { TopBarActions } from './TopBarPortal';
import { DataTable, DataTableColumn, RowActionItem, RowActionMenu } from './DataTable';
import { MessageCircle, RefreshCw, X } from 'lucide-react';

interface Props {
  pedidos: Pedido[];
  usuarioLogado?: Usuario | null;
  empresa?: Empresa | null;
  onClienteAtualizado?: () => void;
}

export const ContasReceberModulo: React.FC<Props> = ({
  pedidos,
  usuarioLogado,
  empresa,
  onClienteAtualizado,
}) => {
  const { toast } = useFeedback();

  const [clientesFiado, setClientesFiado] = useState<Cliente[]>([]);
  const [recebimentosFiado, setRecebimentosFiado] = useState<RecebimentoFiado[]>([]);
  const [filtroAgingFiado, setFiltroAgingFiado] = useState<'TODOS' | '0-7' | '8-30' | '30+'>('TODOS');
  const [clienteBaixaFiado, setClienteBaixaFiado] = useState<Cliente | null>(null);
  const [valorBaixaFiado, setValorBaixaFiado] = useState('');
  const [formaBaixaFiado, setFormaBaixaFiado] = useState<FormaPagamento>('DINHEIRO');
  const [baixandoFiado, setBaixandoFiado] = useState(false);

  const carregarFiadoReceber = async () => {
    try {
      const [resCli, resRec] = await Promise.all([
        fetch('/api/clientes'),
        fetch('/api/financeiro/recebimentos-fiado'),
      ]);
      if (resCli.ok) {
        const data = await resCli.json();
        setClientesFiado(Array.isArray(data) ? data : []);
      }
      if (resRec.ok) {
        const rec = await resRec.json();
        setRecebimentosFiado(Array.isArray(rec) ? rec : []);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    carregarFiadoReceber();
  }, []);

  const handleBaixarFiadoRegua = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteBaixaFiado) return;
    const val = Number(String(valorBaixaFiado).replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) {
      toast.aviso('Informe um valor válido.');
      return;
    }
    setBaixandoFiado(true);
    try {
      const res = await fetch(`/api/clientes/${clienteBaixaFiado.id}/liquidar-fiado`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          valorPago: val,
          formaPagamento: formaBaixaFiado,
          usuarioResponsavel: usuarioLogado?.nome || 'Financeiro',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao baixar fiado.');
      const snapshot = {
        clienteNome: clienteBaixaFiado.nome,
        telefone: clienteBaixaFiado.telefone,
        valorPago: Number(data.valorAbatido),
        formaPagamento: formaBaixaFiado,
        saldoAnterior: Number(data.saldoAnterior),
        saldoAtual: Number(data.saldoAtual),
        operador: usuarioLogado?.nome || 'Financeiro',
      };
      setClienteBaixaFiado(null);
      setValorBaixaFiado('');
      toast.sucesso(`Recebido ${formatarMoeda(snapshot.valorPago)} de ${snapshot.clienteNome}!`);
      imprimirReciboQuitacaoFiado(snapshot, empresa);
      await carregarFiadoReceber();
      onClienteAtualizado?.();
    } catch (err: any) {
      toast.erro(err.message);
    } finally {
      setBaixandoFiado(false);
    }
  };

  const devedoresComAging = useMemo(() => {
    return clientesFiado
      .filter((c) => Number(c.saldoDevedor || 0) > 0.009)
      .map((c) => {
        const dias = diasDividaFiado(pedidos, c.id, Number(c.saldoDevedor || 0));
        const faixa = faixaFiado(dias, Number(c.saldoDevedor || 0));
        return { cliente: c, dias, faixa };
      })
      .filter((item) => filtroAgingFiado === 'TODOS' || item.faixa === filtroAgingFiado)
      .sort((a, b) => b.dias - a.dias);
  }, [clientesFiado, pedidos, filtroAgingFiado]);

  const totalFiadoReceber = devedoresComAging.reduce((acc, d) => acc + Number(d.cliente.saldoDevedor || 0), 0);

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
        <button
          type="button"
          onClick={carregarFiadoReceber}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition-all cursor-pointer"
          title="Atualizar contas a receber"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Atualizar</span>
        </button>
      </TopBarActions>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-black text-sm text-slate-900">Contas a Receber & Régua de Cobrança de Fiado</h3>
          <p className="text-xs text-slate-500">
            Acompanhe aging de vencimento, faça recebimentos parciais e envie cobrança rápida via WhatsApp.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-black text-xs">
            Total a Receber: {formatarMoeda(totalFiadoReceber)}
          </span>
          <div className="flex gap-1 text-xs">
            {(['TODOS', '0-7', '8-30', '30+'] as const).map((fx) => (
              <button
                key={fx}
                onClick={() => setFiltroAgingFiado(fx)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  filtroAgingFiado === fx ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {fx === 'TODOS' ? 'Todos' : `${fx} dias`}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {devedoresComAging.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">Nenhum saldo devedor de fiado nesta faixa.</div>
        ) : (
          <ContasReceberTabela
            rows={devedoresComAging}
            empresaNome={empresa?.nomeFantasia || 'nossa distribuidora'}
            onSelecionarBaixa={(cliente) => {
              setClienteBaixaFiado(cliente);
              setValorBaixaFiado(Number(cliente.saldoDevedor || 0).toFixed(2));
            }}
          />
        )}
      </div>

      {recebimentosFiado.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2">
          <div className="font-black text-xs text-slate-800">Últimos Recebimentos de Fiado</div>
          <div className="space-y-1 max-h-44 overflow-y-auto text-xs">
            {recebimentosFiado.slice(0, 15).map((rf) => (
              <div key={rf.id} className="flex justify-between p-1.5 bg-slate-50 rounded-lg border border-slate-100">
                <span>
                  <strong>{rf.clienteNome}</strong> • {String(rf.formaPagamento).replace(/_/g, ' ')} •{' '}
                  <span className="text-slate-500">{formatarDataHora(rf.criadoEm)}</span>
                </span>
                <strong className="text-emerald-700 font-mono">+{formatarMoeda(rf.valorAbatido)}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {clienteBaixaFiado && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-200">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-emerald-700 text-white">
              <h3 className="font-bold text-sm">Receber Fiado — {clienteBaixaFiado.nome}</h3>
              <button onClick={() => setClienteBaixaFiado(null)} className="text-emerald-100 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleBaixarFiadoRegua} className="p-4 space-y-3 text-xs">
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex justify-between font-bold text-rose-800">
                <span>Saldo Atual:</span>
                <span>{formatarMoeda(clienteBaixaFiado.saldoDevedor || 0)}</span>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Valor Recebido (R$) *</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={clienteBaixaFiado.saldoDevedor}
                  required
                  value={valorBaixaFiado}
                  onChange={(e) => setValorBaixaFiado(e.target.value)}
                  className="w-full p-2 rounded-xl border border-slate-300 font-mono font-black text-base"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Forma de Recebimento</label>
                <select
                  value={formaBaixaFiado}
                  onChange={(e) => setFormaBaixaFiado(e.target.value as FormaPagamento)}
                  className="w-full p-2 rounded-xl border border-slate-300 font-bold"
                >
                  <option value="DINHEIRO">Dinheiro</option>
                  <option value="PIX">PIX</option>
                  <option value="CARTAO_DEBITO">Cartão Débito</option>
                  <option value="CARTAO_CREDITO">Cartão Crédito</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setClienteBaixaFiado(null)} className="px-3 py-2 rounded-xl bg-slate-100 font-bold cursor-pointer">
                  Cancelar
                </button>
                <button type="submit" disabled={baixandoFiado} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
                  {baixandoFiado ? 'Registrando...' : 'Confirmar & Imprimir Recibo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};


const ContasReceberTabela: React.FC<{
  rows: Array<{ cliente: Cliente; dias: number; faixa: '0-7' | '8-30' | '30+' }>;
  empresaNome: string;
  onSelecionarBaixa: (cliente: Cliente) => void;
}> = ({ rows, empresaNome, onSelecionarBaixa }) => {
  type RowItem = { cliente: Cliente; dias: number; faixa: '0-7' | '8-30' | '30+' };

  const columns: DataTableColumn<RowItem>[] = [
    {
      key: 'cliente',
      label: 'Cliente',
      getter: (r) => r.cliente.nome,
      tdClassName: 'font-bold text-slate-900 dark:text-slate-100',
      render: (r) => r.cliente.nome,
    },
    {
      key: 'telefone',
      label: 'Telefone',
      getter: (r) => r.cliente.telefone || '',
      tdClassName: 'text-slate-600 dark:text-slate-300 whitespace-nowrap',
      render: (r) => r.cliente.telefone || '—',
    },
    {
      key: 'bairro',
      label: 'Bairro',
      getter: (r) => r.cliente.bairroNome || '',
      tdClassName: 'text-slate-600 dark:text-slate-300 whitespace-nowrap',
      render: (r) => r.cliente.bairroNome || '—',
    },
    {
      key: 'dias',
      label: 'Dias',
      type: 'number',
      align: 'center',
      getter: (r) => r.dias,
      tdClassName: 'font-mono font-bold text-slate-700 dark:text-slate-200',
      render: (r) => r.dias,
    },
    {
      key: 'faixa',
      label: 'Faixa',
      align: 'center',
      getter: (r) => r.faixa,
      render: (r) => (
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
            r.faixa === '30+'
              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
              : r.faixa === '8-30'
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
          }`}
        >
          {r.faixa}
        </span>
      ),
    },
    {
      key: 'saldo',
      label: 'Saldo Devedor',
      type: 'currency',
      align: 'right',
      getter: (r) => Number(r.cliente.saldoDevedor || 0),
      tdClassName: 'font-mono font-black text-rose-700 dark:text-rose-400 whitespace-nowrap',
      render: (r) => formatarMoeda(r.cliente.saldoDevedor || 0),
    },
    {
      key: 'acoes',
      label: 'Ações',
      align: 'right',
      filterable: false,
      exportable: false,
      render: ({ cliente, dias }) => {
        const telLimpo = (cliente.telefone || '').replace(/\D/g, '');
        const msgZap = encodeURIComponent(
          `Olá ${cliente.nome}! Passando para lembrar do seu saldo em aberto de ${formatarMoeda(cliente.saldoDevedor || 0)} (${dias} dia(s)) com a ${empresaNome}. Podemos enviar nossa chave PIX para quitação?`
        );
        const items: RowActionItem[] = telLimpo
          ? [
              {
                label: 'Cobrar via WhatsApp',
                icon: <MessageCircle className="w-3.5 h-3.5" />,
                variant: 'success',
                onClick: () => window.open(`https://wa.me/55${telLimpo}?text=${msgZap}`, '_blank', 'noopener,noreferrer'),
              },
            ]
          : [];
        return (
          <RowActionMenu
            primary={{
              label: 'Receber / Baixar',
              onClick: () => onSelecionarBaixa(cliente),
              className:
                'px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] cursor-pointer',
            }}
            items={items}
          />
        );
      },
    },
  ];

  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={(r) => r.cliente.id}
      exportFilename="contas-a-receber"
      emptyMessage="Nenhum cliente com saldo em aberto."
    />
  );
};
