import { FormaPagamento, Pedido } from '../types';
import { textoPrevisao } from '../lib/operacaoRegras';
import { nomeItemComCodigo } from '../lib/produto';

function obterNomeEmpresaWhatsApp(fallback: string = 'Disk Entrega & Conveniência'): string {
  if (typeof window !== 'undefined') {
    try {
      const salvo = localStorage.getItem('delivery_auth_empresa');
      if (salvo) {
        const emp = JSON.parse(salvo);
        if (emp?.nomeFantasia) return String(emp.nomeFantasia);
        if (emp?.razaoSocial) return String(emp.razaoSocial);
        if (emp?.nome) return String(emp.nome);
      }
    } catch {}
    const nomeFallback = localStorage.getItem('delivery_empresa_nome');
    if (nomeFallback) return nomeFallback;
  }
  return fallback;
}

function formatarNomeFormaPagamento(forma?: FormaPagamento | string): string {
  switch (forma) {
    case 'CARTAO_CREDITO':
      return 'Cartão de Crédito';
    case 'CARTAO_DEBITO':
      return 'Cartão de Débito';
    case 'A_PRAZO_FIADO':
      return 'À Prazo (Fiado)';
    case 'VALE_PRE_PAGO':
      return 'Vale Pré-Pago';
    case 'DINHEIRO':
      return 'Dinheiro';
    case 'PIX':
      return 'PIX';
    default:
      return String(forma || 'DINHEIRO').replace(/_/g, ' ');
  }
}

function formatarPagamentosWhatsApp(pedido: Pedido): string {
  if (pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length > 1) {
    return pedido.pagamentosPrevistos
      .map(
        (pg) =>
          `${formatarNomeFormaPagamento(pg.forma)} (R$ ${Number(pg.valor || 0).toFixed(2)}${
            pg.forma === 'DINHEIRO' && pg.trocoPara
              ? ` • troco p/ R$ ${Number(pg.trocoPara).toFixed(2)}`
              : ''
          })`
      )
      .join(' + ');
  }
  if (pedido.pagamentosPrevistos && pedido.pagamentosPrevistos.length === 1) {
    const pg = pedido.pagamentosPrevistos[0];
    return `${formatarNomeFormaPagamento(pg.forma)}${
      pg.forma === 'DINHEIRO' && pg.trocoPara
        ? ` (Troco p/ R$ ${Number(pg.trocoPara).toFixed(2)})`
        : ''
    }`;
  }
  return formatarNomeFormaPagamento(pedido.formaPagamentoPrevista);
}

export function formatarTelefoneWhatsApp(telefone: string): string {
  const numLimpo = (telefone || '').replace(/\D/g, '');
  if (!numLimpo) return '';
  return numLimpo.length <= 11 ? `55${numLimpo}` : numLimpo;
}

export function gerarLinkWhatsApp(telefone: string, mensagem: string): string {
  const numComDdi = formatarTelefoneWhatsApp(telefone);
  return `https://wa.me/${numComDdi}?text=${encodeURIComponent(mensagem)}`;
}

export function abrirWhatsApp(telefone: string, mensagem: string): void {
  const url = gerarLinkWhatsApp(telefone, mensagem);
  if (typeof window !== 'undefined') {
    window.open(url, '_blank');
  }
}

export function montarUrlRastreio(token?: string, originParam?: string): string {
  if (!token) return '';
  const origin =
    originParam ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '');
  return origin ? `${origin}/rastreio/${token}` : '';
}

// 1. CONFIRMAÇÃO DE PEDIDO (PDV / PENDENTE / BALCÃO)
export function gerarMensagemConfirmacaoPedido(
  pedido: Pedido,
  nomeEmpresa: string = obterNomeEmpresaWhatsApp()
): string {
  const codigo = pedido.codigo;
  const isBalcao = pedido.tipoEntrega === 'RETIRADA_BALCAO';
  const itensStr = pedido.itens
    .map((item) => {
      const tipoCascoTxt =
        item.tipoVasilhame && item.tipoVasilhame !== 'NENHUM'
          ? ` (${item.tipoVenda === 'COMPLETO' ? 'C/ Casco Novo' : 'Troca de Vasilhame'})`
          : '';
      return `  • ${item.quantidade}x *${nomeItemComCodigo(item)}*${tipoCascoTxt} — R$ ${item.subtotal.toFixed(2)}`;
    })
    .join('\n');

  const tempoEstimado = isBalcao
    ? `🏪 *Modalidade:* Retirada no Balcão (Presencial)`
    : pedido.tipoEntrega === 'AGENDADA' && pedido.dataHoraEntregaAgendada
    ? `🗓️ *Entrega Agendada para:* ${new Date(pedido.dataHoraEntregaAgendada).toLocaleString('pt-BR')}`
    : `⏱️ *${textoPrevisao(pedido.previsaoMinutos)}*`;

  let msg = `Olá, *${pedido.cliente.nome}*! 👋\n\n`;
  msg += `Aqui é da *${nomeEmpresa}*.\n`;
  msg += isBalcao
    ? `Registramos o seu atendimento no balcão (*${codigo}*) com sucesso! 🎉\n\n`
    : `Recebemos o seu pedido *${codigo}* com sucesso! 🎉\n\n`;
  msg += `📋 *Resumo do Pedido:*\n${itensStr}\n\n`;
  if (!isBalcao) {
    msg += `🛵 Taxa de Entrega: R$ ${pedido.taxaEntrega.toFixed(2)}\n`;
  }
  if (pedido.desconto > 0) {
    msg += `🏷️ Desconto: -R$ ${pedido.desconto.toFixed(2)}\n`;
  }
  msg += `💰 *Total: R$ ${pedido.total.toFixed(2)}*\n\n`;
  msg += `💳 *Forma de Pagamento:* ${formatarPagamentosWhatsApp(pedido)}\n`;
  if (
    pedido.trocoPara &&
    pedido.formaPagamentoPrevista === 'DINHEIRO' &&
    (!pedido.pagamentosPrevistos || pedido.pagamentosPrevistos.length <= 1)
  ) {
    msg += `💵 *Troco para:* R$ ${pedido.trocoPara.toFixed(2)} (Devolver: R$ ${(pedido.trocoPara - pedido.total).toFixed(2)})\n`;
  }
  msg += `${tempoEstimado}\n`;

  if (!isBalcao) {
    msg += `\n📍 *Endereço de Entrega:*\n${pedido.cliente.endereco}, ${pedido.cliente.numero} - ${pedido.cliente.bairroNome}\n`;
    if (pedido.cliente.complemento) {
      msg += `Compl: ${pedido.cliente.complemento}\n`;
    }

    // Vasilhames para troca
    const vasilhamesTroca = pedido.itens.filter((it) => it.vasilhamesRecolhidosEsperados > 0);
    if (vasilhamesTroca.length > 0) {
      const totalCascos = vasilhamesTroca.reduce((acc, it) => acc + it.vasilhamesRecolhidosEsperados, 0);
      msg += `\n⚠️ *Lembrete:* Por favor, deixe separado(s) *${totalCascos} casco(s) vazio(s)* para troca com o entregador.\n`;
    }
  }

  if (pedido.cashbackGanho && pedido.cashbackGanho > 0) {
    msg += `\n✨ *Você acumulou R$ ${pedido.cashbackGanho.toFixed(2)} em Cashback* nesta compra!`;
  }

  const linkRastreio = !isBalcao ? montarUrlRastreio(pedido.rastreioToken) : '';
  if (linkRastreio) {
    msg += `\n\n📍 *Acompanhe seu pedido em tempo real:*\n${linkRastreio}`;
  }

  if (pedido.pixCopiaCola) {
    msg += `\n\n💠 *PIX Copia e Cola (R$ ${pedido.total.toFixed(2)}):*\n${pedido.pixCopiaCola}`;
  }

  msg += isBalcao
    ? `\n\nObrigado pela preferência! Se precisar de algo, estamos à disposição por aqui.`
    : `\n\nAssim que o entregador sair para rota, avisaremos você por aqui! Se precisar de algo, basta responder esta mensagem.`;
  return msg;
}

// 2. SAIU PARA ENTREGA (EM ROTA)
export function gerarMensagemSaiuParaEntrega(
  pedido: Pedido,
  nomeEmpresa: string = obterNomeEmpresaWhatsApp()
): string {
  const codigo = pedido.codigo;
  let msg = `Olá, *${pedido.cliente.nome}*! 🛵💨\n\n`;
  msg += `Boas notícias da *${nomeEmpresa}*!\n`;
  msg += `O seu pedido *${codigo}* *ACABOU DE SAIR PARA ENTREGA* e está a caminho da sua residência!\n\n`;

  if (pedido.entregadorNome) {
    msg += `👤 *Entregador(a):* ${pedido.entregadorNome}\n`;
  }
  msg += `📍 *Destino:* ${pedido.cliente.endereco}, ${pedido.cliente.numero} - ${pedido.cliente.bairroNome}\n`;
  msg += `💰 *Valor a Pagar:* R$ ${pedido.total.toFixed(2)} (${formatarPagamentosWhatsApp(pedido)})\n\n`;

  // Vasilhames
  const vasilhamesTroca = pedido.itens.filter((it) => it.vasilhamesRecolhidosEsperados > 0);
  if (vasilhamesTroca.length > 0) {
    const totalCascos = vasilhamesTroca.reduce((acc, it) => acc + it.vasilhamesRecolhidosEsperados, 0);
    msg += `📦 Lembre-se de deixar separado(s) *${totalCascos} vasilhame(s) vazio(s)* para entrega ao motorista.\n\n`;
  }

  const linkRastreio = montarUrlRastreio(pedido.rastreioToken);
  if (linkRastreio) {
    msg += `🔗 *Acompanhe ao vivo:* ${linkRastreio}\n\n`;
  }

  msg += `O entregador já está na sua região e chegará em poucos minutos. Fique atento(a) à campainha/portão! 🔔`;
  return msg;
}

// 2.1 CHEGUEI NO LOCAL (ENTREGADOR) E COBRANÇA PIX
export function gerarMensagemChegueiNoLocal(
  pedido: Pedido,
  nomeEmpresa: string = obterNomeEmpresaWhatsApp()
): string {
  return (
    `Olá, *${pedido.cliente.nome}*! 🔔\n\n` +
    `Sou o entregador da *${nomeEmpresa}* e acabei de chegar com o seu pedido *${pedido.codigo}* no endereço ` +
    `${pedido.cliente.endereco}, ${pedido.cliente.numero}.\n\n` +
    `Valor: *R$ ${pedido.total.toFixed(2)}* (${formatarPagamentosWhatsApp(pedido)}).` +
    (pedido.pixCopiaCola ? `\n\n💠 *PIX Copia e Cola:*\n${pedido.pixCopiaCola}` : '')
  );
}

export function gerarMensagemCobrancaPix(
  pedido: Pedido,
  nomeEmpresa: string = obterNomeEmpresaWhatsApp()
): string {
  return (
    `Olá, *${pedido.cliente.nome}*! 💠\n\n` +
    `Segue o código *PIX Copia e Cola* do pedido *${pedido.codigo}* (*${nomeEmpresa}*):\n` +
    `💰 Valor: *R$ ${pedido.total.toFixed(2)}*\n\n` +
    `${pedido.pixCopiaCola || ''}\n\n` +
    `Basta copiar o código acima e colar em *Pix > Pix Copia e Cola* no app do seu banco.`
  );
}

// 3. ENTREGA CONCLUÍDA & PÓS-VENDA
export function gerarMensagemConclusaoEntrega(
  pedido: Pedido,
  nomeEmpresa: string = obterNomeEmpresaWhatsApp()
): string {
  const codigo = pedido.codigo;
  const isBalcao = pedido.tipoEntrega === 'RETIRADA_BALCAO';
  let msg = `Olá, *${pedido.cliente.nome}*! ✅\n\n`;
  msg += isBalcao
    ? `Agradecemos pela retirada do seu pedido *${codigo}* no balcão da *${nomeEmpresa}*!\n\n`
    : `Confirmamos a entrega do seu pedido *${codigo}* pela *${nomeEmpresa}*!\n\n`;
  msg += `Esperamos que tenha tido uma excelente experiência com nosso atendimento e agilidade.\n\n`;

  if (pedido.cashbackGanho && pedido.cashbackGanho > 0) {
    msg += `🎁 *Saldo de Cashback Ganho:* R$ ${pedido.cashbackGanho.toFixed(2)} para usar no seu próximo pedido!\n\n`;
  }

  msg += `⭐ Como foi seu atendimento hoje? Sua avaliação é muito importante para nós!\n\n`;
  msg += `Guarde nosso contato para o seu próximo pedido. Tenha um ótimo dia! 💙`;
  return msg;
}

// 4. FUNÇÃO POLIMÓRFICA RETROCOMPATÍVEL
export function gerarMensagemWhatsApp(
  pedido: Pedido,
  tipoOuNome?: 'AUTO' | 'CONFIRMACAO' | 'ROTA' | 'DESPACHADO' | 'CONCLUIDO' | string,
  nomeEmpresaParam?: string
): string {
  let tipo: 'AUTO' | 'CONFIRMACAO' | 'ROTA' | 'CONCLUIDO' = 'AUTO';
  let nomeEmpresa = obterNomeEmpresaWhatsApp();

  if (tipoOuNome === 'DESPACHADO') {
    tipo = 'ROTA';
    if (nomeEmpresaParam) nomeEmpresa = nomeEmpresaParam;
  } else if (tipoOuNome === 'CONFIRMACAO' || tipoOuNome === 'ROTA' || tipoOuNome === 'CONCLUIDO' || tipoOuNome === 'AUTO') {
    tipo = tipoOuNome;
    if (nomeEmpresaParam) nomeEmpresa = nomeEmpresaParam;
  } else if (typeof tipoOuNome === 'string') {
    nomeEmpresa = tipoOuNome;
  }

  if (tipo === 'CONFIRMACAO') {
    return gerarMensagemConfirmacaoPedido(pedido, nomeEmpresa);
  }
  if (tipo === 'ROTA') {
    return gerarMensagemSaiuParaEntrega(pedido, nomeEmpresa);
  }
  if (tipo === 'CONCLUIDO') {
    return gerarMensagemConclusaoEntrega(pedido, nomeEmpresa);
  }

  // AUTO com base no status do pedido
  if (pedido.status === 'EM_ROTA') {
    return gerarMensagemSaiuParaEntrega(pedido, nomeEmpresa);
  }
  if (pedido.status === 'ENTREGUE' || pedido.status === 'CONCLUIDO') {
    return gerarMensagemConclusaoEntrega(pedido, nomeEmpresa);
  }
  return gerarMensagemConfirmacaoPedido(pedido, nomeEmpresa);
}

export async function dispararWhatsAppServidor(params: {
  telefone: string;
  mensagem: string;
  pedidoId?: string;
  evento?: string;
}): Promise<{ enviadoWebhook: boolean; linkWaMe: string }> {
  const linkFallback = gerarLinkWhatsApp(params.telefone, params.mensagem);
  try {
    const res = await fetch('/api/whatsapp/disparar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (res.ok) {
      const data = await res.json();
      return {
        enviadoWebhook: Boolean(data.enviadoWebhook),
        linkWaMe: data.linkWaMe || linkFallback,
      };
    }
  } catch {
    // Fallback para link wa.me
  }
  return { enviadoWebhook: false, linkWaMe: linkFallback };
}
