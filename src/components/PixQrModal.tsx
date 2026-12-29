import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, CheckCircle2, Copy, MessageCircle, QrCode, X } from 'lucide-react';
import { Pedido } from '../types';
import { formatarMoeda } from '../lib/thermalPrinter';
import { abrirWhatsApp, gerarMensagemCobrancaPix } from '../utils/whatsapp';
import { useFeedback } from './FeedbackSystem';
import { useIsTabActive } from '../contexts/ActiveTabContext';

interface PixQrModalProps {
  pedido: Pedido | null;
  nomeEmpresa?: string;
  onClose: () => void;
  onPedidoAtualizado?: (pedido: Pedido) => void;
}

export const PixQrModal: React.FC<PixQrModalProps> = ({
  pedido,
  nomeEmpresa,
  onClose,
  onPedidoAtualizado,
}) => {
  const { toast } = useFeedback();
  const isTabActive = useIsTabActive();
  const [qrSvgUrl, setQrSvgUrl] = useState<string>('');
  const [copiado, setCopiado] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [pedidoLocal, setPedidoLocal] = useState<Pedido | null>(pedido);

  useEffect(() => {
    setPedidoLocal(pedido);
    setCopiado(false);
  }, [pedido]);

  useEffect(() => {
    let ativo = true;
    const codigo = pedidoLocal?.pixCopiaCola;
    if (!codigo) {
      setQrSvgUrl('');
      return;
    }
    QRCode.toDataURL(codigo, { width: 240, margin: 1 })
      .then((url) => {
        if (ativo) setQrSvgUrl(url);
      })
      .catch(() => {
        if (ativo) setQrSvgUrl('');
      });
    return () => {
      ativo = false;
    };
  }, [pedidoLocal?.pixCopiaCola]);

  useEffect(() => {
    if (!pedido || !isTabActive) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pedido, onClose, isTabActive]);

  if (!pedidoLocal) return null;

  const handleGerarPix = async () => {
    setCarregando(true);
    try {
      const res = await fetch(`/api/pedidos/${pedidoLocal.id}/gerar-pix`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar código PIX.');
      setPedidoLocal(data.pedido);
      onPedidoAtualizado?.(data.pedido);
      toast.sucesso('Código PIX gerado!');
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao gerar PIX.');
    } finally {
      setCarregando(false);
    }
  };

  const handleConfirmarPago = async () => {
    setConfirmando(true);
    try {
      const res = await fetch(`/api/pedidos/${pedidoLocal.id}/confirmar-pix`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao confirmar PIX.');
      setPedidoLocal(data.pedido);
      onPedidoAtualizado?.(data.pedido);
      toast.sucesso(`PIX do pedido ${pedidoLocal.codigo} marcado como PAGO!`);
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao confirmar PIX.');
    } finally {
      setConfirmando(false);
    }
  };

  const handleCopiar = async () => {
    if (!pedidoLocal.pixCopiaCola) return;
    try {
      await navigator.clipboard.writeText(pedidoLocal.pixCopiaCola);
      setCopiado(true);
      toast.sucesso('Código PIX Copia e Cola copiado!');
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      toast.erro('Não foi possível copiar automaticamente. Selecione o texto abaixo.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="text-sm font-black">Cobrança PIX • Pedido {pedidoLocal.codigo}</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Valor: <strong className="text-emerald-600">{formatarMoeda(pedidoLocal.total)}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">Status do PIX:</span>
            <span
              className={`px-2 py-0.5 rounded-full font-black text-[11px] ${
                pedidoLocal.pixStatus === 'PAGO'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {pedidoLocal.pixStatus === 'PAGO' ? 'PAGO CONFIRMADO' : 'AGUARDANDO PAGAMENTO'}
            </span>
          </div>

          {!pedidoLocal.pixCopiaCola ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-center space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Gere o QR Code e Copia e Cola oficial usando a Chave PIX da empresa.
              </p>
              <button
                type="button"
                onClick={handleGerarPix}
                disabled={carregando}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {carregando ? 'Gerando PIX...' : 'Gerar QR Code PIX'}
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-col items-center justify-center p-3 bg-white rounded-xl border border-slate-200">
                {qrSvgUrl ? (
                  <img src={qrSvgUrl} alt="QR Code PIX" className="w-48 h-48 object-contain" />
                ) : (
                  <div className="w-48 h-48 flex items-center justify-center text-xs text-slate-400">
                    Gerando QR...
                  </div>
                )}
                {pedidoLocal.pixTxid && (
                  <span className="text-[10px] font-mono text-slate-500 mt-1">TXID: {pedidoLocal.pixTxid}</span>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">PIX Copia e Cola</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={pedidoLocal.pixCopiaCola}
                    className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleCopiar}
                    className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiado ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiado ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {pedidoLocal.cliente?.telefone && (
                  <button
                    type="button"
                    onClick={() =>
                      abrirWhatsApp(pedidoLocal.cliente.telefone, gerarMensagemCobrancaPix(pedidoLocal, nomeEmpresa))
                    }
                    className="py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Enviar PIX no WhatsApp</span>
                  </button>
                )}
                {pedidoLocal.pixStatus !== 'PAGO' && (
                  <button
                    type="button"
                    onClick={handleConfirmarPago}
                    disabled={confirmando}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{confirmando ? 'Confirmando...' : 'Confirmar PIX Recebido'}</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
