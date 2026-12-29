import { Empresa, Pedido } from '../types';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function temCoordenadasValidas(lat?: number, lng?: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (lat !== 0 || lng !== 0)
  );
}

function getEmpresaHeaderInfo(empresa?: Empresa | null): { nome: string; telefone: string; cidadeUf: string } {
  let emp = empresa;
  if (!emp && typeof window !== 'undefined') {
    try {
      const salvo = localStorage.getItem('delivery_auth_empresa');
      if (salvo) emp = JSON.parse(salvo);
    } catch {}
  }
  const nomeFallback = typeof window !== 'undefined' ? localStorage.getItem('delivery_empresa_nome') : null;
  return {
    nome: (emp?.nomeFantasia || nomeFallback || 'DISK ENTREGA & CONVENIÊNCIA').toUpperCase(),
    telefone: emp?.telefone || '(11) 98765-4321',
    cidadeUf: emp?.cidade ? `${emp.cidade}${emp.estado ? ` - ${emp.estado}` : ''}` : 'Delivery & Atendimento',
  };
}

export function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
}

export function formatarDataHora(isoString?: string): string {
  if (!isoString) return '--';
  const data = new Date(isoString);
  return data.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function gerarTextoComandaTermica(pedido: Pedido, empresa?: Empresa | null): string {
  const linha = '========================================';
  const linhaDiv = '----------------------------------------';
  const infoEmp = getEmpresaHeaderInfo(empresa);

  let txt = '';
  txt += `${linha}\n`;
  txt += `  ${infoEmp.nome.slice(0, 36).padEnd(36, ' ')}  \n`;
  txt += `  ${infoEmp.cidadeUf.slice(0, 36).padEnd(36, ' ')}  \n`;
  txt += `  TEL / WHATSAPP: ${infoEmp.telefone.slice(0, 20)}  \n`;
  txt += `${linha}\n`;
  txt += `PEDIDO: ${pedido.codigo}    DATA: ${formatarDataHora(pedido.criadoEm)}\n`;
  txt += `STATUS: ${pedido.status}\n`;

  if (pedido.tipoEntrega === 'AGENDADA' && pedido.dataHoraEntregaAgendada) {
    txt += `[!] ENTREGA AGENDADA: ${formatarDataHora(pedido.dataHoraEntregaAgendada)}\n`;
  } else if (pedido.tipoEntrega === 'RETIRADA_BALCAO') {
    txt += `TIPO: RETIRADA NO BALCAO (PRESENCIAL)\n`;
  } else {
    txt += `TIPO: ENTREGA IMEDIATA\n`;
  }

  if (pedido.entregadorNome) {
    txt += `ENTREGADOR: ${pedido.entregadorNome}\n`;
  }
  txt += `${linhaDiv}\n`;
  txt += `CLIENTE: ${pedido.cliente.nome}\n`;
  txt += `TEL: ${pedido.cliente.telefone}\n`;
  txt += `END: ${pedido.cliente.endereco}, ${pedido.cliente.numero}\n`;
  if (pedido.cliente.complemento) {
    txt += `COMPL: ${pedido.cliente.complemento}\n`;
  }
  txt += `BAIRRO: ${pedido.cliente.bairroNome}\n`;
  if (pedido.cliente.referencia) {
    txt += `REF: ${pedido.cliente.referencia}\n`;
  }
  if (temCoordenadasValidas(pedido.cliente?.lat, pedido.cliente?.lng)) {
    txt += `GPS: ${pedido.cliente.lat.toFixed(6)}, ${pedido.cliente.lng.toFixed(6)}\n`;
  }
  txt += `${linhaDiv}\n`;
  txt += `QTD  ITEM / DESCRICAO            VALOR\n`;
  txt += `${linhaDiv}\n`;

  pedido.itens.forEach((it) => {
    const tipoCascoLabel =
      it.tipoVasilhame && it.tipoVasilhame !== 'NENHUM'
        ? ` (${it.tipoVenda === 'RECARGA' ? 'RECARGA' : 'COMPLETO'})`
        : '';
    const desc = `${it.quantidade}x ${it.nomeProduto}${tipoCascoLabel}`;
    const vlr = formatarMoeda(it.subtotal).padStart(10, ' ');
    txt += `${desc.slice(0, 28).padEnd(28, ' ')} ${vlr}\n`;
    if (it.vasilhamesRecolhidosEsperados > 0) {
      txt += `  [!] RECOLHER ${it.vasilhamesRecolhidosEsperados} CASCO(S) ${it.tipoVasilhame}\n`;
    }
  });

  txt += `${linhaDiv}\n`;
  txt += `SUBTOTAL:                    ${formatarMoeda(pedido.subtotal).padStart(12, ' ')}\n`;
  txt += `TAXA ENTREGA (${pedido.cliente.bairroNome}): ${formatarMoeda(pedido.taxaEntrega).padStart(10, ' ')}\n`;
  if (pedido.desconto > 0) {
    txt += `DESCONTO:                    ${formatarMoeda(pedido.desconto).padStart(12, ' ')}\n`;
  }
  txt += `TOTAL A PAGAR:               ${formatarMoeda(pedido.total).padStart(12, ' ')}\n`;
  txt += `${linhaDiv}\n`;

  if (pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 1) {
    txt += `FORMA PAGTO: MULTIPLAS FORMAS (${pedido.pagamentosPrevistos.length})\n`;
    pedido.pagamentosPrevistos.forEach((pg, i) => {
      txt += `  ${i + 1}. ${pg.forma}: ${formatarMoeda(pg.valor)}`;
      if (pg.forma === 'DINHEIRO' && pg.trocoPara) {
        txt += ` (Troco p/ ${formatarMoeda(pg.trocoPara)} -> Devolver ${formatarMoeda(Math.max(0, pg.trocoPara - pg.valor))})`;
      }
      txt += `\n`;
    });
  } else {
    txt += `FORMA PAGTO: ${pedido.formaPagamentoPrevista}\n`;
    if (pedido.trocoPara && pedido.formaPagamentoPrevista === 'DINHEIRO') {
      const troco = Math.max(0, pedido.trocoPara - pedido.total);
      txt += `PAGTO EM DINHEIRO: LEVAR TROCO P/ ${formatarMoeda(pedido.trocoPara)}\n`;
      txt += `VALOR DO TROCO A DEVOLVER: ${formatarMoeda(troco)}\n`;
    }
  }

  if (pedido.observacoes) {
    txt += `OBS: ${pedido.observacoes}\n`;
  }
  txt += `${linha}\n`;
  txt += `     OBRIGADO PELA PREFERENCIA!         \n`;
  txt += `   VIA DE ENTREGA / BACKUP IMPRESSO     \n`;
  txt += `${linha}\n\n\n`;

  return txt;
}

export function imprimirComanda(pedido: Pedido, empresa?: Empresa | null) {
  const infoEmp = getEmpresaHeaderInfo(empresa);
  const temGps = temCoordenadasValidas(pedido.cliente?.lat, pedido.cliente?.lng);
  const printableHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>Comanda - ${escapeHtml(pedido.codigo)}</title>
        <style>
          @page {
            size: 80mm auto;
            margin: 0mm;
          }
          body {
            font-family: 'Courier New', Courier, monospace;
            font-size: 12px;
            line-height: 1.25;
            margin: 0;
            padding: 8px;
            width: 76mm;
            color: #000;
            background: #fff;
          }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .divider { border-bottom: 1px dashed #000; margin: 4px 0; }
          .double-divider { border-bottom: 2px solid #000; margin: 6px 0; }
          .flex-between { display: flex; justify-content: space-between; }
          .box-aviso { border: 1px solid #000; padding: 4px; margin: 4px 0; font-size: 11px; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="center bold" style="font-size: 14px;">${escapeHtml(infoEmp.nome)}</div>
        <div class="center">${escapeHtml(infoEmp.cidadeUf)}</div>
        <div class="center">Tel / WhatsApp: ${escapeHtml(infoEmp.telefone)}</div>
        <div class="double-divider"></div>
        
        <div class="flex-between bold">
          <span>PEDIDO: ${escapeHtml(pedido.codigo)}</span>
          <span>${escapeHtml(formatarDataHora(pedido.criadoEm))}</span>
        </div>
        <div><strong>Status:</strong> ${escapeHtml(pedido.status)}</div>
        ${
          pedido.tipoEntrega === 'AGENDADA' && pedido.dataHoraEntregaAgendada
            ? `<div class="box-aviso">⏰ ENTREGA AGENDADA: ${escapeHtml(formatarDataHora(pedido.dataHoraEntregaAgendada))}</div>`
            : pedido.tipoEntrega === 'RETIRADA_BALCAO'
            ? '<div class="box-aviso">🏪 RETIRADA NO BALCÃO (PRESENCIAL)</div>'
            : '<div><strong>Entrega:</strong> Imediata</div>'
        }
        ${pedido.entregadorNome ? `<div><strong>Entregador:</strong> ${escapeHtml(pedido.entregadorNome)}</div>` : ''}
        
        <div class="divider"></div>
        <div><strong>CLIENTE:</strong> ${escapeHtml(pedido.cliente?.nome)}</div>
        <div><strong>TEL:</strong> ${escapeHtml(pedido.cliente?.telefone)}</div>
        <div><strong>END:</strong> ${escapeHtml(pedido.cliente?.endereco)}, ${escapeHtml(pedido.cliente?.numero)}</div>
        ${pedido.cliente?.complemento ? `<div><strong>COMPL:</strong> ${escapeHtml(pedido.cliente.complemento)}</div>` : ''}
        <div><strong>BAIRRO:</strong> ${escapeHtml(pedido.cliente?.bairroNome)}</div>
        ${pedido.cliente?.referencia ? `<div><strong>REF:</strong> ${escapeHtml(pedido.cliente.referencia)}</div>` : ''}
        ${
          temGps
            ? `<div style="font-size: 10px;"><strong>GPS:</strong> ${pedido.cliente.lat.toFixed(5)}, ${pedido.cliente.lng.toFixed(5)}</div>`
            : ''
        }
        
        <div class="divider"></div>
        <div class="bold">ITENS:</div>
        ${pedido.itens
          .map(
            (it) => `
          <div class="flex-between">
            <span>${escapeHtml(it.quantidade)}x ${escapeHtml(it.nomeProduto)}${
              it.tipoVasilhame && it.tipoVasilhame !== 'NENHUM'
                ? ` <small>(${it.tipoVenda === 'RECARGA' ? 'RECARGA' : 'COMPLETO'})</small>`
                : ''
            }</span>
            <span>${escapeHtml(formatarMoeda(it.subtotal))}</span>
          </div>
          ${
            it.vasilhamesRecolhidosEsperados > 0
              ? `<div class="box-aviso">[!] RECOLHER ${escapeHtml(it.vasilhamesRecolhidosEsperados)} CASCO(S) VAZIO(S) ${escapeHtml(it.tipoVasilhame)}</div>`
              : ''
          }
        `
          )
          .join('')}
        
        <div class="divider"></div>
        <div class="flex-between"><span>Subtotal:</span><span>${escapeHtml(formatarMoeda(pedido.subtotal))}</span></div>
        <div class="flex-between"><span>Taxa Entrega (${escapeHtml(pedido.cliente?.bairroNome)}):</span><span>${escapeHtml(formatarMoeda(pedido.taxaEntrega))}</span></div>
        ${pedido.desconto > 0 ? `<div class="flex-between"><span>Desconto:</span><span>-${escapeHtml(formatarMoeda(pedido.desconto))}</span></div>` : ''}
        <div class="double-divider"></div>
        <div class="flex-between bold" style="font-size: 14px;">
          <span>TOTAL:</span>
          <span>${escapeHtml(formatarMoeda(pedido.total))}</span>
        </div>
        
        <div class="divider"></div>
        ${
          pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 1
            ? `
          <div class="bold">FORMA DE PAGTO: MULTIPLAS (${escapeHtml(pedido.pagamentosPrevistos.length)})</div>
          ${pedido.pagamentosPrevistos
            .map(
              (p) => `
            <div class="flex-between" style="font-size: 11px;">
              <span>• ${escapeHtml(p.forma)}:</span>
              <span>${escapeHtml(formatarMoeda(p.valor))}</span>
            </div>
            ${
              p.forma === 'DINHEIRO' && p.trocoPara
                ? `<div style="font-size: 10px; padding-left: 8px;">Troco p/ ${escapeHtml(formatarMoeda(p.trocoPara))} (Devolver: ${escapeHtml(formatarMoeda(Math.max(0, p.trocoPara - p.valor)))})</div>`
                : ''
            }
          `
            )
            .join('')}
        `
            : `
          <div class="bold">FORMA DE PAGAMENTO: ${escapeHtml(pedido.formaPagamentoPrevista)}</div>
          ${
            pedido.trocoPara && pedido.formaPagamentoPrevista === 'DINHEIRO'
              ? `<div class="box-aviso">LEVAR TROCO P/ ${escapeHtml(formatarMoeda(pedido.trocoPara))} (TROCO: ${escapeHtml(formatarMoeda(Math.max(0, pedido.trocoPara - pedido.total)))})</div>`
              : ''
          }
        `
        }
        ${pedido.observacoes ? `<div><strong>OBS:</strong> ${escapeHtml(pedido.observacoes)}</div>` : ''}
        
        <div class="double-divider"></div>
        <div class="center" style="font-size: 10px;">Via de Backup Impresso para o Entregador</div>
        <div class="center bold">Obrigado pela Preferencia!</div>
      </body>
    </html>
  `;

  const printWindow = window.open('', '_blank', 'width=400,height=600');
  if (printWindow) {
    printWindow.document.write(printableHtml);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  }
}

function imprimirDocumentoTermico80mm(titulo: string, corpoHtml: string, empresa?: Empresa | null) {
  const infoEmp = getEmpresaHeaderInfo(empresa);
  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${escapeHtml(titulo)}</title>
        <style>
          @page { size: 80mm auto; margin: 0mm; }
          body {
            font-family: 'Courier New', Courier, monospace;
            font-size: 12px;
            line-height: 1.3;
            margin: 0;
            padding: 8px;
            width: 76mm;
            color: #000;
            background: #fff;
          }
          .center { text-align: center; }
          .bold { font-weight: bold; }
          .divider { border-bottom: 1px dashed #000; margin: 5px 0; }
          .double-divider { border-bottom: 2px solid #000; margin: 6px 0; }
          .flex-between { display: flex; justify-content: space-between; }
          .box-aviso { border: 1px solid #000; padding: 5px; margin: 6px 0; font-size: 11px; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="center bold" style="font-size: 14px;">${escapeHtml(infoEmp.nome)}</div>
        <div class="center">${escapeHtml(infoEmp.cidadeUf)}</div>
        <div class="center">Tel / WhatsApp: ${escapeHtml(infoEmp.telefone)}</div>
        <div class="double-divider"></div>
        ${corpoHtml}
        <div class="double-divider"></div>
        <div class="center" style="margin-top: 18px;">_______________________________</div>
        <div class="center" style="font-size: 10px;">Assinatura / Conferencia</div>
        <div class="center bold" style="margin-top: 6px;">Obrigado pela Preferencia!</div>
      </body>
    </html>
  `;
  const printWindow = window.open('', '_blank', 'width=400,height=550');
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  }
}

export function imprimirReciboQuitacaoFiado(
  dados: {
    clienteNome: string;
    telefone?: string;
    valorPago: number;
    formaPagamento: string;
    saldoAnterior: number;
    saldoAtual: number;
    operador?: string;
  },
  empresa?: Empresa | null
) {
  const agora = formatarDataHora(new Date().toISOString());
  const formaLabel = String(dados.formaPagamento || 'DINHEIRO').replace(/_/g, ' ');
  const corpo = `
    <div class="center bold" style="font-size: 13px;">COMPROVANTE DE QUITACAO / FIADO</div>
    <div class="center" style="font-size: 10px;">Emitido em: ${escapeHtml(agora)}</div>
    <div class="divider"></div>
    <div><strong>CLIENTE:</strong> ${escapeHtml(dados.clienteNome)}</div>
    ${dados.telefone ? `<div><strong>TELEFONE:</strong> ${escapeHtml(dados.telefone)}</div>` : ''}
    ${dados.operador ? `<div><strong>ATENDENTE:</strong> ${escapeHtml(dados.operador)}</div>` : ''}
    <div class="divider"></div>
    <div class="flex-between"><span>Saldo Anterior:</span><span>${escapeHtml(formatarMoeda(dados.saldoAnterior))}</span></div>
    <div class="flex-between bold" style="font-size: 13px; margin: 3px 0;">
      <span>VALOR RECEBIDO:</span>
      <span>${escapeHtml(formatarMoeda(dados.valorPago))}</span>
    </div>
    <div class="flex-between"><span>Forma de Pagto:</span><span class="bold">${escapeHtml(formaLabel)}</span></div>
    <div class="double-divider"></div>
    <div class="box-aviso flex-between">
      <span>SALDO RESTANTE:</span>
      <span>${dados.saldoAtual <= 0 ? 'QUITADO (R$ 0,00)' : escapeHtml(formatarMoeda(dados.saldoAtual))}</span>
    </div>
  `;
  imprimirDocumentoTermico80mm(`Recibo Fiado - ${dados.clienteNome}`, corpo, empresa);
}

export function imprimirReciboDevolucaoCasco(
  dados: {
    clienteNome: string;
    telefone?: string;
    tipoVasilhame: string;
    quantidadeDevolvida: number;
    pendenteAnterior: number;
    pendenteAtual: number;
    motivo?: string;
    operador?: string;
  },
  empresa?: Empresa | null
) {
  const agora = formatarDataHora(new Date().toISOString());
  const corpo = `
    <div class="center bold" style="font-size: 13px;">COMPROVANTE DE DEVOLUCAO DE CASCO</div>
    <div class="center" style="font-size: 10px;">Emitido em: ${escapeHtml(agora)}</div>
    <div class="divider"></div>
    <div><strong>CLIENTE:</strong> ${escapeHtml(dados.clienteNome)}</div>
    ${dados.telefone ? `<div><strong>TELEFONE:</strong> ${escapeHtml(dados.telefone)}</div>` : ''}
    ${dados.operador ? `<div><strong>ATENDENTE:</strong> ${escapeHtml(dados.operador)}</div>` : ''}
    <div class="divider"></div>
    <div><strong>VASILHAME:</strong> ${dados.tipoVasilhame === 'P20L' ? 'Galao Agua 20L' : escapeHtml(dados.tipoVasilhame === 'P13' ? 'Botijao Gas P13' : dados.tipoVasilhame)}</div>
    <div class="flex-between"><span>Pendencia Anterior:</span><span>${escapeHtml(dados.pendenteAnterior)} un</span></div>
    <div class="flex-between bold" style="font-size: 13px; margin: 3px 0;">
      <span>DEVOLVIDO NA BASE:</span>
      <span>${escapeHtml(dados.quantidadeDevolvida)} un</span>
    </div>
    ${dados.motivo ? `<div style="font-size: 10px;"><strong>OBS:</strong> ${escapeHtml(dados.motivo)}</div>` : ''}
    <div class="double-divider"></div>
    <div class="box-aviso flex-between">
      <span>PENDENCIA RESTANTE:</span>
      <span>${dados.pendenteAtual <= 0 ? 'ZERO PENDENCIAS' : `${escapeHtml(dados.pendenteAtual)} un`}</span>
    </div>
  `;
  imprimirDocumentoTermico80mm(`Recibo Casco - ${dados.clienteNome}`, corpo, empresa);
}
