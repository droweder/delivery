/**
 * Gerador de Payload PIX EMV (BR Code / Copia e Cola) sem dependências externas.
 * Compatível com navegador e Node.js.
 */

function limparTextoPix(texto: string, maxLen: number, fallback: string): string {
  const normalizado = String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 .\-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalizado) return fallback;
  return normalizado.slice(0, maxLen);
}

export function sanitizarTxid(txid?: string | null): string {
  const limpo = String(txid || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 25);
  return limpo || '***';
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function calcularCrc16Ccitt(payloadSemCrc: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadSemCrc.length; i++) {
    crc ^= payloadSemCrc.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface GerarPixPayloadParams {
  chavePix: string;
  nomeRecebedor?: string | null;
  cidade?: string | null;
  valor?: number | null;
  txid?: string | null;
  descricao?: string | null;
}

export function gerarPixCopiaCola(params: GerarPixPayloadParams): string {
  const chave = String(params.chavePix || '').trim();
  if (!chave) {
    throw new Error('Chave PIX da empresa não configurada.');
  }

  const nome = limparTextoPix(params.nomeRecebedor || '', 25, 'MOVEDELIVERY').toUpperCase();
  const cidade = limparTextoPix(params.cidade || '', 15, 'SAO PAULO').toUpperCase();
  const txid = sanitizarTxid(params.txid);
  const valorNum = Number(params.valor || 0);

  let merchantAccountInfo = tlv('00', 'br.gov.bcb.pix') + tlv('01', chave);
  if (params.descricao) {
    const desc = limparTextoPix(params.descricao, 40, '');
    if (desc) {
      merchantAccountInfo += tlv('02', desc);
    }
  }

  let payload = '';
  payload += tlv('00', '01'); // Payload Format Indicator
  payload += tlv('26', merchantAccountInfo); // Merchant Account Information
  payload += tlv('52', '0000'); // Merchant Category Code
  payload += tlv('53', '986'); // BRL
  if (Number.isFinite(valorNum) && valorNum > 0) {
    payload += tlv('54', valorNum.toFixed(2));
  }
  payload += tlv('58', 'BR'); // Country Code
  payload += tlv('59', nome); // Merchant Name
  payload += tlv('60', cidade); // Merchant City
  payload += tlv('62', tlv('05', txid)); // Additional Data Field Template (txid)
  payload += '6304'; // CRC16 header

  const crc = calcularCrc16Ccitt(payload);
  return `${payload}${crc}`;
}

export function gerarUrlQrCodePix(payloadCopiaCola: string, tamanho = 240): string {
  const size = Math.max(120, Math.min(512, Math.floor(tamanho)));
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(payloadCopiaCola)}`;
}
