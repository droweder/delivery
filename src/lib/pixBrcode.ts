/**
 * Gerador oficial de PIX Copia e Cola (padrão EMV QRCPS / BACEN) com CRC16-CCITT.
 * Funciona offline tanto no servidor Node quanto no navegador.
 */

function tlv(id: string, valor: string): string {
  const len = String(valor.length).padStart(2, '0');
  return `${id}${len}${valor}`;
}

function limparTextoEmv(texto: string, maxLen: number, fallback: string): string {
  const norm = (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 .\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = norm || fallback;
  return base.slice(0, maxLen).trim() || fallback;
}

function limparTxid(txid?: string): string {
  const limpo = (txid || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 25);
  return limpo || '***';
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface PixBrCodeInput {
  chavePix: string;
  nomeRecebedor: string;
  cidadeRecebedor?: string;
  valor?: number;
  txid?: string;
  descricao?: string;
}

export function gerarBrCodePix(input: PixBrCodeInput): string {
  const chave = (input.chavePix || '').trim();
  if (!chave) {
    throw new Error('Chave PIX da empresa não configurada.');
  }

  const nome = limparTextoEmv(input.nomeRecebedor, 25, 'DISK ENTREGA');
  const cidade = limparTextoEmv(input.cidadeRecebedor || 'SAO PAULO', 15, 'SAO PAULO');
  const txid = limparTxid(input.txid);

  let merchantInfo = tlv('00', 'br.gov.bcb.pix') + tlv('01', chave);
  if (input.descricao) {
    const desc = limparTextoEmv(input.descricao, 40, '');
    if (desc && merchantInfo.length + desc.length + 4 <= 99) {
      merchantInfo += tlv('02', desc);
    }
  }

  const valorNum = Number(input.valor || 0);
  const campos = [
    tlv('00', '01'),
    tlv('26', merchantInfo),
    tlv('52', '0000'),
    tlv('53', '986'),
    ...(valorNum > 0 ? [tlv('54', valorNum.toFixed(2))] : []),
    tlv('58', 'BR'),
    tlv('59', nome),
    tlv('60', cidade),
    tlv('62', tlv('05', txid)),
  ].join('');

  const semCrc = `${campos}6304`;
  return `${semCrc}${crc16Ccitt(semCrc)}`;
}
