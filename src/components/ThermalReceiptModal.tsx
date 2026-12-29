import React, { useState } from 'react';
import { Empresa, Pedido } from '../types';
import {
  formatarMoeda,
  formatarDataHora,
  gerarTextoComandaTermica,
  gerarTextoViaProducao,
  imprimirComanda,
  imprimirViaProducao,
  imprimirViaWebSerial,
  temCoordenadasValidas,
  temSuporteWebSerial,
} from '../lib/thermalPrinter';
import { useModules } from '../contexts/TenantContext';
import { useFeedback } from './FeedbackSystem';
import { nomeItemComCodigo } from '../lib/produto';
import { Printer, X, AlertTriangle, ChefHat, Usb } from 'lucide-react';

interface Props {
  pedido: Pedido | null;
  empresa?: Empresa | null;
  onClose: () => void;
}

export const ThermalReceiptModal: React.FC<Props> = ({ pedido, empresa: empresaProp, onClose }) => {
  const { empresa: empresaCtx } = useModules();
  const { toast } = useFeedback();
  const [imprimindoSerial, setImprimindoSerial] = useState(false);

  if (!pedido) return null;

  let empresaInfo: Empresa | null = empresaProp || empresaCtx || null;
  if (!empresaInfo && typeof window !== 'undefined') {
    try {
      const salvo = localStorage.getItem('delivery_auth_empresa');
      if (salvo) empresaInfo = JSON.parse(salvo);
    } catch {}
  }

  const nomeExibicao =
    empresaInfo?.nomeFantasia ||
    (typeof window !== 'undefined' ? localStorage.getItem('delivery_empresa_nome') : null) ||
    'Disk Entrega & Conveniência';
  const telefoneExibicao = empresaInfo?.telefone || '(11) 98765-4321';
  const subtituloExibicao = empresaInfo?.cidade
    ? `${empresaInfo.cidade}${empresaInfo.estado ? ` / ${empresaInfo.estado}` : ''}${empresaInfo.cnpj ? ` • CNPJ: ${empresaInfo.cnpj}` : ''}`
    : 'Água Mineral, Gás GLP & Bebidas';

  const temGps = temCoordenadasValidas(pedido.cliente?.lat, pedido.cliente?.lng);
  const pagamentos = pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 0 ? pedido.pagamentosPrevistos : null;

  const handleImprimirComanda = () => {
    const ok = imprimirComanda(pedido, empresaInfo);
    if (!ok) {
      toast.aviso('O navegador bloqueou a janela de impressão. Libere popups para este site.');
    }
  };

  const handleImprimirProducao = () => {
    const ok = imprimirViaProducao(pedido, empresaInfo);
    if (!ok) {
      toast.aviso('O navegador bloqueou a janela de impressão. Libere popups para este site.');
    }
  };

  const handleWebSerial = async (tipo: 'COMANDA' | 'PRODUCAO') => {
    setImprimindoSerial(true);
    try {
      const texto =
        tipo === 'PRODUCAO'
          ? gerarTextoViaProducao(pedido, empresaInfo)
          : gerarTextoComandaTermica(pedido, empresaInfo);
      const res = await imprimirViaWebSerial(texto);
      if (res.ok) {
        toast.sucesso('Enviado diretamente para a impressora térmica USB/Serial!');
      } else {
        toast.aviso(res.error || 'Não foi possível imprimir via Web Serial.');
      }
    } finally {
      setImprimindoSerial(false);
    }
  };

  return (
    <div
      id="thermal-receipt-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-xl bg-[#eaecf0] shadow-2xl overflow-hidden border border-slate-200 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-xs">Comanda Térmica (80mm)</h3>
              <p className="text-[10px] text-slate-500">Via entrega, via produção e impressão ESC/POS</p>
            </div>
          </div>
          <button
            id="btn-close-thermal-modal"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Paper Receipt Simulation */}
        <div className="p-3 bg-slate-100 max-h-[62vh] overflow-y-auto">
          <div className="bg-[#eaecf0] p-3.5 rounded-lg shadow-xs border border-slate-200 font-mono text-[11px] text-slate-800 space-y-2.5">
            <div className="text-center border-b border-dashed border-slate-300 pb-2">
              {empresaInfo?.configuracoes?.logoUrl && (
                <img
                  src={empresaInfo.configuracoes.logoUrl}
                  alt={nomeExibicao}
                  className="max-h-14 max-w-[140px] mx-auto mb-1.5 object-contain grayscale contrast-125"
                />
              )}
              <div className="font-black text-xs tracking-wider uppercase text-slate-900">{nomeExibicao}</div>
              <div className="text-[10px] text-slate-500">{subtituloExibicao}</div>
              <div className="text-[10px] text-slate-500">WhatsApp / Tel: {telefoneExibicao}</div>
            </div>

            <div className="flex justify-between font-black text-xs">
              <span>PEDIDO: {pedido.codigo}</span>
              <span className="font-normal text-[10px]">{formatarDataHora(pedido.criadoEm)}</span>
            </div>
            <div className="text-[10px] flex flex-wrap items-center gap-1.5">
              <span className="font-black">STATUS: </span>
              <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 font-bold">{pedido.status}</span>
              {pedido.tipoEntrega === 'AGENDADA' && pedido.dataHoraEntregaAgendada && (
                <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-900 font-bold">
                  ⏰ AGENDADA: {formatarDataHora(pedido.dataHoraEntregaAgendada)}
                </span>
              )}
              {pedido.tipoEntrega === 'RETIRADA_BALCAO' && (
                <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-900 font-bold">
                  🏪 RETIRADA BALCÃO
                </span>
              )}
            </div>
            {pedido.entregadorNome && (
              <div className="text-[10px] bg-slate-50 p-1 rounded border border-slate-200">
                <span className="font-bold">ENTREGADOR: </span>
                {pedido.entregadorNome}
              </div>
            )}

            <div className="border-t border-dashed border-slate-300 pt-1.5 space-y-0.5 text-[10px]">
              <div className="font-bold text-slate-900">DADOS DO CLIENTE:</div>
              <div><strong>Nome:</strong> {pedido.cliente?.nome}</div>
              <div><strong>Tel:</strong> {pedido.cliente?.telefone}</div>
              <div><strong>End:</strong> {pedido.cliente?.endereco}, {pedido.cliente?.numero}</div>
              {pedido.cliente?.complemento && <div><strong>Compl:</strong> {pedido.cliente.complemento}</div>}
              <div><strong>Bairro:</strong> {pedido.cliente?.bairroNome}</div>
              {pedido.cliente?.referencia && <div className="text-amber-900 bg-amber-50 p-0.5 rounded"><strong>Ref:</strong> {pedido.cliente.referencia}</div>}
              {temGps && typeof pedido.cliente?.lat === 'number' && typeof pedido.cliente?.lng === 'number' && (
                <div className="text-[9px] text-slate-500">
                  GPS: {Number(pedido.cliente.lat).toFixed(5)}, {Number(pedido.cliente.lng).toFixed(5)}
                </div>
              )}
            </div>

            {/* Items */}
            <div className="border-t border-dashed border-slate-300 pt-1.5 space-y-1">
              <div className="font-bold text-slate-900 text-[10px]">ITENS:</div>
              {pedido.itens.map((it, idx) => (
                <div key={idx} className="space-y-0.5">
                  <div className="flex justify-between">
                    <span>
                      {it.quantidade}x {nomeItemComCodigo(it)}{' '}
                      {it.tipoVasilhame && it.tipoVasilhame !== 'NENHUM' && (
                        <span className="text-[9px] text-slate-500">
                          ({it.tipoVenda === 'RECARGA' ? 'RECARGA' : 'COMPLETO'})
                        </span>
                      )}
                    </span>
                    <span className="font-bold font-mono">{formatarMoeda(it.subtotal)}</span>
                  </div>
                  {it.vasilhamesRecolhidosEsperados > 0 && (
                    <div className="text-[9px] text-amber-800 bg-amber-50 px-1 py-0.2 rounded flex items-center gap-1 font-bold">
                      <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                      RECOLHER {it.vasilhamesRecolhidosEsperados} CASCO(S) {it.tipoVasilhame}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Totals */}
            <div className="border-t border-dashed border-slate-300 pt-1.5 space-y-0.5 text-[10px]">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span className="font-mono">{formatarMoeda(pedido.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxa Entrega ({pedido.cliente?.bairroNome}):</span>
                <span className="font-mono">{formatarMoeda(pedido.taxaEntrega)}</span>
              </div>
              {pedido.desconto > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Desconto:</span>
                  <span className="font-mono">-{formatarMoeda(pedido.desconto)}</span>
                </div>
              )}
              <div className="flex justify-between font-black text-xs border-t border-slate-300 pt-1 text-slate-900">
                <span>TOTAL A PAGAR:</span>
                <span className="font-mono text-blue-700">{formatarMoeda(pedido.total)}</span>
              </div>
            </div>

            {/* Payment & Observations */}
            <div className="border-t border-dashed border-slate-300 pt-1.5 space-y-1 text-[10px]">
              {pagamentos && pagamentos.length > 1 ? (
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-900">
                    PAGAMENTO MÚLTIPLO ({pagamentos.length} formas):
                  </div>
                  {pagamentos.map((pg, idx) => (
                    <div key={idx} className="pl-2 space-y-0.5">
                      <div className="flex justify-between">
                        <span>• {pg.forma.replace(/_/g, ' ')}</span>
                        <span className="font-bold font-mono">{formatarMoeda(pg.valor)}</span>
                      </div>
                      {pg.forma === 'DINHEIRO' && pg.trocoPara && (
                        <div className="text-[9px] text-emerald-800 bg-emerald-50 px-1 rounded">
                          Troco p/ {formatarMoeda(pg.trocoPara)} (Devolver {formatarMoeda(pg.trocoPara - pg.valor)})
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div>
                    <strong>Forma de Pagamento:</strong>{' '}
                    <span className="font-black text-blue-700">{pedido.formaPagamentoPrevista.replace(/_/g, ' ')}</span>
                  </div>
                  {pedido.trocoPara && pedido.formaPagamentoPrevista === 'DINHEIRO' && (
                    <div className="p-1 rounded bg-emerald-50 text-emerald-900 border border-emerald-200">
                      <strong>Troco para:</strong> {formatarMoeda(pedido.trocoPara)} (Devolver{' '}
                      {formatarMoeda(pedido.trocoPara - pedido.total)})
                    </div>
                  )}
                </>
              )}
              {pedido.observacoes && (
                <div className="p-1 rounded bg-slate-100 text-slate-700">
                  <strong>Obs:</strong> {pedido.observacoes}
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 text-center text-[9px] text-slate-400">
              <div>*** COMPROVANTE NÃO FISCAL - BACKUP ROTA ***</div>
              <div>{nomeExibicao} • Impressão ESC/POS 80mm</div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-2.5 bg-[#eaecf0] border-t border-slate-100 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              id="btn-close-thermal-dialog"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-200 transition-colors"
            >
              Fechar
            </button>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleImprimirProducao}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 transition-all cursor-pointer"
                title="Imprimir comanda simplificada para preparação / cozinha"
              >
                <ChefHat className="w-3.5 h-3.5" />
                Via Produção
              </button>
              <button
                id="btn-print-thermal-receipt"
                onClick={handleImprimirComanda}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 transition-all shadow-xs active:scale-95 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir Comanda
              </button>
            </div>
          </div>
          {temSuporteWebSerial() && (
            <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-200/80">
              <button
                type="button"
                disabled={imprimindoSerial}
                onClick={() => handleWebSerial('COMANDA')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-slate-800 hover:bg-slate-900 text-white disabled:opacity-50 cursor-pointer"
              >
                <Usb className="w-3 h-3" />
                {imprimindoSerial ? 'Enviando...' : 'Web Serial Direta (USB)'}
              </button>
              <button
                type="button"
                disabled={imprimindoSerial}
                onClick={() => handleWebSerial('PRODUCAO')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold bg-slate-700 hover:bg-slate-800 text-white disabled:opacity-50 cursor-pointer"
              >
                <ChefHat className="w-3 h-3" />
                Serial Produção
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
