import React from 'react';
import {
  KeyRound,
  CheckCircle2,
  XCircle,
  ShoppingBag,
  Sliders,
  Truck,
  RotateCcw,
} from 'lucide-react';
import { LISTA_PERMISSOES_DETALHADAS, PERMISSOES_PADRAO_PERFIL } from './GestaoUsuarios';

/**
 * Visão somente leitura da Matriz de Permissões por perfil.
 * Disponível apenas para o Super Admin (Gerenciamento de Clientes).
 */
export const MatrizPermissoes: React.FC = () => {
  const colunas: Array<{ label: string; perfil: 'SUPER_ADMIN' | 'ADMIN' | 'GERENTE' | 'ATENDENTE_PDV' | 'ENTREGADOR' }> = [
    { label: 'Super Admin', perfil: 'SUPER_ADMIN' },
    { label: 'Admin', perfil: 'ADMIN' },
    { label: 'Gerente', perfil: 'GERENTE' },
    { label: 'Atendente PDV', perfil: 'ATENDENTE_PDV' },
    { label: 'Entregador', perfil: 'ENTREGADOR' },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-800/40">
          <div>
            <h3 className="font-black text-sm text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400" />
              <span>Matriz de Acessos e Perfis do Sistema</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Visão de consulta das regras padrão e permissões operacionais por perfil (somente leitura).
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 self-start sm:self-auto">
            {LISTA_PERMISSOES_DETALHADAS.length} permissões auditáveis
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-800/60 text-[11px] font-bold uppercase tracking-wider text-slate-400 select-none">
                <th className="py-2 px-3">Funcionalidade / Regra</th>
                <th className="py-2 px-3">Categoria</th>
                {colunas.map((c) => (
                  <th key={c.perfil} className="py-2 px-3 text-center">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-medium">
              {LISTA_PERMISSOES_DETALHADAS.map((perm) => (
                <tr key={perm.chave} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-1.5 px-3">
                    <div className="font-bold text-white text-xs">{perm.titulo}</div>
                    <div className="text-[10px] text-slate-400">{perm.descricao}</div>
                  </td>
                  <td className="py-1.5 px-3 whitespace-nowrap">
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                      {perm.categoria}
                    </span>
                  </td>
                  {colunas.map((c) => {
                    const ativo = Boolean(PERMISSOES_PADRAO_PERFIL[c.perfil]?.[perm.chave]);
                    return (
                      <td key={c.perfil} className="py-1.5 px-3 text-center">
                        {ativo ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mx-auto" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-slate-600 mx-auto" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs">
        <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3">
          Trilha de Auditoria e Responsabilidades no Sistema
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60">
            <div className="flex items-center gap-2 text-blue-400 font-bold text-xs">
              <ShoppingBag className="w-4 h-4" />
              <span>Quem Emitiu o Pedido</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Vinculado ao atendente/caixa logado no momento da venda.
            </p>
          </div>
          <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60">
            <div className="flex items-center gap-2 text-indigo-400 font-bold text-xs">
              <Sliders className="w-4 h-4" />
              <span>Quem Despachou</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Registrado na atribuição da rota no Kanban pelo gerente.
            </p>
          </div>
          <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60">
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
              <Truck className="w-4 h-4" />
              <span>Quem Entregou</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Registrado na baixa de entrega com GPS e cascos recolhidos.
            </p>
          </div>
          <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-xs">
              <RotateCcw className="w-4 h-4" />
              <span>Devolução p/ Correção</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Permite ao entregador devolver pedidos com motivo para o emitente.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
