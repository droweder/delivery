import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import type {
  AuditLogRegistro,
  BairroTaxa,
  Empresa,
  FaturaSaas,
  ModuloSistema,
  PerfilUsuario,
  PermissoesUsuario,
  PlanoEmpresa,
  Produto,
  SolicitacaoUpgrade,
  Usuario,
} from '../../types.js';
import type { ServerRouteContext } from '../types.js';
import {
  PLANOS_PRESETS,
  calcularValorSugeridoModulos,
  normalizarModulosComDependencias,
  obterModulosContratadosPermanentes,
} from '../../config/modulesCatalog.js';

const DEFAULT_PERMISSOES_PERFIL: Record<PerfilUsuario, PermissoesUsuario> = {
  SUPER_ADMIN: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    operarCaixaBalcao: true,
    realizarAcertoCaixa: true,
    gerenciarJornadas: true,
    gerenciarContasPagar: true,
    gerenciarContasReceber: true,
    verDreFinanceiro: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: true,
    configurarRegrasNegocio: true,
    importarErp: true,
  },
  ADMIN: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    operarCaixaBalcao: true,
    realizarAcertoCaixa: true,
    gerenciarJornadas: true,
    gerenciarContasPagar: true,
    gerenciarContasReceber: true,
    verDreFinanceiro: true,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: true,
    configurarRegrasNegocio: true,
    importarErp: true,
  },
  GERENTE: {
    emitirPedidos: true,
    despacharPedidos: true,
    cancelarPedidos: true,
    editarPedidos: true,
    devolverPedidos: true,
    operarCaixaBalcao: true,
    realizarAcertoCaixa: true,
    gerenciarJornadas: true,
    gerenciarContasPagar: false,
    gerenciarContasReceber: true,
    verDreFinanceiro: false,
    ajustarEstoque: true,
    verDashboardGerencial: true,
    acessarCadastros: true,
    gerenciarUsuarios: false,
    configurarRegrasNegocio: false,
    importarErp: true,
  },
  ATENDENTE_PDV: {
    emitirPedidos: true,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: true,
    devolverPedidos: false,
    operarCaixaBalcao: false,
    realizarAcertoCaixa: false,
    gerenciarJornadas: false,
    gerenciarContasPagar: false,
    gerenciarContasReceber: false,
    verDreFinanceiro: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: false,
    gerenciarUsuarios: false,
    configurarRegrasNegocio: false,
    importarErp: false,
  },
  ENTREGADOR: {
    emitirPedidos: false,
    despacharPedidos: false,
    cancelarPedidos: false,
    editarPedidos: false,
    devolverPedidos: true,
    operarCaixaBalcao: false,
    realizarAcertoCaixa: false,
    gerenciarJornadas: false,
    gerenciarContasPagar: false,
    gerenciarContasReceber: false,
    verDreFinanceiro: false,
    ajustarEstoque: false,
    verDashboardGerencial: false,
    acessarCadastros: false,
    gerenciarUsuarios: false,
    configurarRegrasNegocio: false,
    importarErp: false,
  },
};

function limparAsciiPix(valor: string, maxLen: number): string {
  const normalized = String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 .\-/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (normalized || 'MOVEDELIVERY').slice(0, maxLen);
}

function tlv(id: string, val: string): string {
  const len = String(val.length).padStart(2, '0');
  return `${id}${len}${val}`;
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if (crc & 0x8000) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function gerarPayloadPixSaas(params: {
  chavePix: string;
  nomeRecebedor: string;
  cidade: string;
  valor: number;
  txid: string;
}): string {
  const chave = params.chavePix.trim();
  const nome = limparAsciiPix(params.nomeRecebedor, 25);
  const cidade = limparAsciiPix(params.cidade, 15);
  const txidLimpo = params.txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || 'MOVEDELIVERY';

  const merchantAccount = tlv('00', 'br.gov.bcb.pix') + tlv('01', chave);
  const valorTag = params.valor > 0 ? tlv('54', params.valor.toFixed(2)) : '';
  const additionalData = tlv('05', txidLimpo);

  const semCrc =
    tlv('00', '01') +
    tlv('26', merchantAccount) +
    tlv('52', '0000') +
    tlv('53', '986') +
    valorTag +
    tlv('58', 'BR') +
    tlv('59', nome) +
    tlv('60', cidade) +
    tlv('62', additionalData) +
    '6304';

  return semCrc + crc16Ccitt(semCrc);
}

function gerarSlugUnico(nomeFantasia: string, empresasExistentes: Empresa[]): string {
  const base =
    String(nomeFantasia || 'loja')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'loja';

  const usados = new Set(
    empresasExistentes.map((e) => (e.slug || '').toLowerCase()).filter(Boolean)
  );
  if (!usados.has(base)) return base;
  let contador = 2;
  while (usados.has(`${base}-${contador}`)) {
    contador += 1;
  }
  return `${base}-${contador}`;
}

function addDaysIsoDate(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

function mapFaturaFromDb(r: any): FaturaSaas {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId,
    empresaNome: r.empresa_nome || r.empresaNome || '',
    competencia: r.competencia || new Date().toISOString().slice(0, 7),
    valor: Number(r.valor ?? 0),
    vencimento: String(r.vencimento || new Date().toISOString().slice(0, 10)).slice(0, 10),
    status: r.status || 'PENDENTE',
    metodoPagamento: r.metodo_pagamento || r.metodoPagamento || 'PIX',
    pixCopiaCola: r.pix_copia_cola || r.pixCopiaCola || undefined,
    externalId: r.external_id || r.externalId || undefined,
    pagoEm: r.pago_em || r.pagoEm || undefined,
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
  };
}

function mapFaturaToDb(f: FaturaSaas) {
  return {
    id: f.id,
    empresa_id: f.empresaId,
    empresa_nome: f.empresaNome,
    competencia: f.competencia,
    valor: Number(f.valor || 0),
    vencimento: f.vencimento.slice(0, 10),
    status: f.status,
    metodo_pagamento: f.metodoPagamento || 'PIX',
    pix_copia_cola: f.pixCopiaCola || null,
    external_id: f.externalId || null,
    pago_em: f.pagoEm || null,
    criado_em: f.criadoEm,
  };
}

function mapAuditFromDb(r: any): AuditLogRegistro {
  return {
    id: r.id,
    empresaId: r.empresa_id || r.empresaId || undefined,
    usuarioId: r.usuario_id || r.usuarioId || undefined,
    usuarioNome: r.usuario_nome || r.usuarioNome || undefined,
    acao: r.acao || '',
    entidade: r.entidade || '',
    entidadeId: r.entidade_id || r.entidadeId || undefined,
    detalhes: r.detalhes || undefined,
    ip: r.ip || undefined,
    criadoEm: r.criado_em || r.criadoEm || new Date().toISOString(),
  };
}

async function syncFaturasSaas(ctx: ServerRouteContext): Promise<FaturaSaas[]> {
  const state = ctx.getState();
  const sb = ctx.getSupabase();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('faturas_saas')
        .select('*')
        .order('criado_em', { ascending: false })
        .limit(500);
      if (!error && Array.isArray(data)) {
        const mapped = data.map(mapFaturaFromDb);
        state.faturasSaas.splice(0, state.faturasSaas.length, ...mapped);
      }
    } catch {
      // fallback em memória
    }
  }
  return state.faturasSaas;
}

async function persistirFaturaSaas(ctx: ServerRouteContext, fatura: FaturaSaas) {
  const sb = ctx.getSupabase();
  if (!sb) return;
  try {
    await sb.from('faturas_saas').upsert([mapFaturaToDb(fatura)]);
  } catch (err: any) {
    console.warn('[SaaS Fatura] Erro ao persistir fatura no Supabase:', err?.message || err);
  }
}

async function criarCobrancaPixAsaas(params: {
  ctx: ServerRouteContext;
  empresa: Empresa;
  fatura: FaturaSaas;
}): Promise<{ externalId: string; pixCopiaCola: string; qrCodeBase64?: string } | null> {
  const apiKey = (process.env.ASAAS_API_KEY || '').trim();
  if (!apiKey) return null;

  const baseUrl = (process.env.ASAAS_API_URL || 'https://api.asaas.com/v3').replace(/\/+$/, '');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    access_token: apiKey,
  };

  try {
    let customerId = params.empresa.gatewayCustomerId;
    if (!customerId) {
      const cleanDoc = (params.empresa.cnpj || '').replace(/\D/g, '');
      const cleanPhone = (params.empresa.telefone || '').replace(/\D/g, '');
      const custRes = await fetch(`${baseUrl}/customers`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: params.empresa.nomeFantasia || params.empresa.razaoSocial || 'Cliente MoveDelivery',
          cpfCnpj: cleanDoc.length === 11 || cleanDoc.length === 14 ? cleanDoc : undefined,
          email: params.empresa.email || undefined,
          mobilePhone: cleanPhone.length >= 10 ? cleanPhone : undefined,
          externalReference: params.empresa.id,
        }),
      });
      const custData: any = await custRes.json().catch(() => null);
      if (custRes.ok && custData?.id) {
        customerId = custData.id;
        params.empresa.gatewayCustomerId = customerId;
        const sb = params.ctx.getSupabase();
        if (sb) {
          await sb
            .from('empresas')
            .update({ gateway_customer_id: customerId })
            .eq('id', params.empresa.id);
        }
      }
    }

    if (!customerId) return null;

    const payRes = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customer: customerId,
        billingType: 'PIX',
        value: Number(params.fatura.valor.toFixed(2)),
        dueDate: params.fatura.vencimento.slice(0, 10),
        description: `Assinatura MoveDelivery - Competência ${params.fatura.competencia}`,
        externalReference: params.fatura.id,
      }),
    });
    const payData: any = await payRes.json().catch(() => null);
    if (!payRes.ok || !payData?.id) return null;

    const qrRes = await fetch(`${baseUrl}/payments/${payData.id}/pixQrCode`, {
      method: 'GET',
      headers,
    });
    const qrData: any = await qrRes.json().catch(() => null);
    if (!qrRes.ok || !qrData?.payload) return null;

    return {
      externalId: String(payData.id),
      pixCopiaCola: String(qrData.payload),
      qrCodeBase64: qrData.encodedImage ? String(qrData.encodedImage) : undefined,
    };
  } catch (err: any) {
    console.warn('[Asaas PIX] Falha na integração Asaas, usando fallback EMV local:', err?.message || err);
    return null;
  }
}

export function registerSaasAuthSecurityRoutes(app: Express, ctx: ServerRouteContext) {
  // --------------------------------------------------------------------------
  // 1. ONBOARDING SELF-SERVICE PÚBLICO (Trial 14 dias + Auto-Login)
  // --------------------------------------------------------------------------
  app.post('/api/auth/cadastro-gratis', async (req: Request, res: Response) => {
    try {
      await ctx.ensureInitialSync();
      const body = req.body || {};
      const nomeFantasia = String(body.nomeFantasia || body.nomeEmpresa || '').trim();
      const razaoSocial = String(body.razaoSocial || nomeFantasia).trim();
      const cnpj = String(body.cnpj || '').trim();
      const telefone = String(body.telefone || '').trim();
      const cidade = String(body.cidade || 'São Paulo').trim();
      const estado = String(body.estado || 'SP').trim().toUpperCase().slice(0, 2) || 'SP';
      const nomeResponsavel = String(body.nomeResponsavel || body.nome || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const senha = String(body.senha || '').trim();
      const planoSolicitado = (String(body.plano || 'PRO').toUpperCase() as PlanoEmpresa);
      const plano: PlanoEmpresa = PLANOS_PRESETS[planoSolicitado] ? planoSolicitado : 'PRO';

      if (!nomeFantasia) {
        return res.status(400).json({ error: 'Informe o nome da sua empresa ou distribuidora.' });
      }
      if (!nomeResponsavel) {
        return res.status(400).json({ error: 'Informe o nome do responsável pela conta.' });
      }
      if (!email || !email.includes('@') || !email.includes('.')) {
        return res.status(400).json({ error: 'Informe um e-mail válido para acesso.' });
      }
      if (senha.length < 6) {
        return res.status(400).json({ error: 'A senha deve conter no mínimo 6 caracteres.' });
      }

      const [emps, usrs] = await Promise.all([ctx.getFreshEmpresas(), ctx.getFreshUsuarios()]);
      const state = ctx.getState();

      const emailJaExiste = usrs.some(
        (u) =>
          (u.email && u.email.toLowerCase().trim() === email) ||
          (u.login && u.login.toLowerCase().trim() === email)
      );
      if (emailJaExiste) {
        return res.status(409).json({
          error: `Já existe uma conta cadastrada com o e-mail "${email}". Faça login ou recupere sua senha.`,
        });
      }

      const cnpjDigitos = cnpj.replace(/\D/g, '');
      if (cnpjDigitos.length === 14) {
        const cnpjJaExiste = emps.some((e) => (e.cnpj || '').replace(/\D/g, '') === cnpjDigitos);
        if (cnpjJaExiste) {
          return res.status(409).json({
            error: 'Já existe uma empresa cadastrada com este CNPJ na plataforma.',
          });
        }
      }

      const agora = new Date();
      const agoraIso = agora.toISOString();
      const proximoVencimento = addDaysIsoDate(agora, 14);
      const preset = PLANOS_PRESETS[plano];
      const modulosSolicitados = Array.isArray(body.modulosAtivos) && body.modulosAtivos.length > 0
        ? (body.modulosAtivos as ModuloSistema[])
        : preset.modulos;
      const modulosAtivos = normalizarModulosComDependencias(modulosSolicitados);

      const empresaId = `emp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const slug = gerarSlugUnico(nomeFantasia, emps);

      const novaEmpresa: Empresa = {
        id: empresaId,
        razaoSocial,
        nomeFantasia,
        cnpj: cnpj || 'ISENTO',
        telefone,
        email,
        cidade,
        estado,
        endereco: '',
        plano,
        status: 'ATIVO',
        assinaturaStatus: 'TRIAL',
        proximoVencimento,
        slug,
        limiteUsuarios: preset.limiteUsuarios,
        limitePedidosMes: preset.limitePedidosMes,
        valorMensalidade: preset.valorMensalidade,
        totalPedidosRealizados: 0,
        totalUsuariosAtivos: 1,
        observacoes: 'Cadastro self-service (Trial 14 dias)',
        criadoEm: agoraIso,
        ultimoAcesso: agoraIso,
        modulosAtivos,
        configuracoes: {
          cobrarTaxaEntregaPadrao: 5,
          bloquearVendaSemEstoque: true,
        },
      };

      const novoAdmin: Usuario & { tokenVersion?: number } = {
        id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        empresaId: novaEmpresa.id,
        nome: nomeResponsavel,
        login: email,
        email,
        senha: ctx.hashSenha(senha),
        telefone,
        perfil: 'ADMIN',
        cargo: 'Administrador',
        ativo: true,
        pinAcesso: String(Math.floor(1000 + Math.random() * 9000)),
        permissoes: { ...DEFAULT_PERMISSOES_PERFIL.ADMIN },
        criadoEm: agoraIso,
        ultimoAcesso: agoraIso,
        tokenVersion: 1,
      };

      state.empresas.push(novaEmpresa);
      state.usuarios.push(novoAdmin);

      // Seed mínimo operacional por empresa para evitar tela vazia no primeiro acesso
      const bairroCentro: BairroTaxa | null = modulosAtivos.includes('delivery_rotas')
        ? {
            id: `b_${Date.now()}_1`,
            empresaId: novaEmpresa.id,
            nome: 'Centro',
            taxaEntrega: 5,
            tempoMedioMin: 25,
            ativo: true,
          }
        : null;
      if (bairroCentro) state.bairros.push(bairroCentro);

      const prodSeed: Produto = modulosAtivos.includes('vasilhames')
        ? {
            id: `p_${Date.now()}_gas`,
            empresaId: novaEmpresa.id,
            codigo: 'GAS-P13',
            nome: 'Gás de Cozinha P13 (13kg)',
            marca: 'Padrão',
            tipoItem: 'PRODUTO_FINAL',
            unidadeMedida: 'UN',
            categoria: 'GAS',
            tipoVasilhame: 'P13',
            precoRecarga: 115,
            precoCompleto: 280,
            precoCusto: 85,
            estoqueAtual: 20,
            estoqueCheio: 20,
            estoqueVazio: 10,
            estoqueMinimo: 5,
            permiteVendaCasco: true,
            maisUtilizado: true,
            vendasCount: 0,
          }
        : {
            id: `p_${Date.now()}_prod`,
            empresaId: novaEmpresa.id,
            codigo: 'PROD-001',
            nome: 'Produto Inicial',
            marca: 'Padrão',
            tipoItem: 'PRODUTO_FINAL',
            unidadeMedida: 'UN',
            categoria: 'OUTROS',
            tipoVasilhame: 'NENHUM',
            precoRecarga: 25,
            precoCompleto: 25,
            precoCusto: 12,
            estoqueAtual: 20,
            estoqueCheio: 20,
            estoqueVazio: 0,
            estoqueMinimo: 5,
            permiteVendaCasco: false,
            maisUtilizado: true,
            vendasCount: 0,
          };
      state.produtos.push(prodSeed);

      const sb = ctx.getSupabase();
      if (sb) {
        const empRow = {
          id: novaEmpresa.id,
          razao_social: novaEmpresa.razaoSocial,
          nome_fantasia: novaEmpresa.nomeFantasia,
          cnpj: novaEmpresa.cnpj,
          telefone: novaEmpresa.telefone,
          email: novaEmpresa.email,
          cidade: novaEmpresa.cidade,
          estado: novaEmpresa.estado,
          endereco: novaEmpresa.endereco,
          plano: novaEmpresa.plano,
          status: novaEmpresa.status,
          assinatura_status: novaEmpresa.assinaturaStatus,
          proximo_vencimento: novaEmpresa.proximoVencimento,
          slug: novaEmpresa.slug,
          limite_usuarios: novaEmpresa.limiteUsuarios,
          limite_pedidos_mes: novaEmpresa.limitePedidosMes,
          valor_mensalidade: novaEmpresa.valorMensalidade,
          observacoes: novaEmpresa.observacoes,
          modulos_ativos: novaEmpresa.modulosAtivos,
          configuracoes: novaEmpresa.configuracoes,
          criado_em: novaEmpresa.criadoEm,
          ultimo_acesso: novaEmpresa.ultimoAcesso,
        };
        const { error: errEmp } = await sb.from('empresas').insert([empRow]);
        if (errEmp) {
          console.error('[Cadastro Grátis] Erro ao inserir empresa:', errEmp.message);
          return res.status(500).json({ error: `Erro ao criar empresa no banco de dados: ${errEmp.message}` });
        }

        await ctx.sincronizarEmpresaModulosSupabase(novaEmpresa.id, modulosAtivos, 'PLANO', novaEmpresa);

        const { error: errUsr } = await sb.from('usuarios').insert([
          {
            id: novoAdmin.id,
            empresa_id: novaEmpresa.id,
            nome: novoAdmin.nome,
            login: novoAdmin.login,
            email: novoAdmin.email,
            senha: novoAdmin.senha,
            pin_acesso: novoAdmin.pinAcesso,
            telefone: novoAdmin.telefone,
            perfil: novoAdmin.perfil,
            cargo: novoAdmin.cargo,
            ativo: true,
            token_version: 1,
            permissoes: novoAdmin.permissoes,
            criado_em: novoAdmin.criadoEm,
            ultimo_acesso: novoAdmin.ultimoAcesso,
          },
        ]);
        if (errUsr) {
          console.error('[Cadastro Grátis] Erro ao inserir usuário admin:', errUsr.message);
          return res.status(500).json({ error: `Erro ao criar usuário administrador: ${errUsr.message}` });
        }

        if (bairroCentro) {
          await sb.from('bairros_taxas').insert([
            {
              id: bairroCentro.id,
              empresa_id: novaEmpresa.id,
              nome: bairroCentro.nome,
              taxa_entrega: bairroCentro.taxaEntrega,
              tempo_medio_min: bairroCentro.tempoMedioMin,
              ativo: true,
            },
          ]);
        }

        await sb.from('produtos').insert([
          {
            id: prodSeed.id,
            empresa_id: novaEmpresa.id,
            codigo: prodSeed.codigo,
            nome: prodSeed.nome,
            marca: prodSeed.marca,
            tipo_item: prodSeed.tipoItem,
            unidade_medida: prodSeed.unidadeMedida,
            categoria: prodSeed.categoria,
            tipo_vasilhame: prodSeed.tipoVasilhame,
            preco_recarga: prodSeed.precoRecarga,
            preco_completo: prodSeed.precoCompleto,
            preco_custo: prodSeed.precoCusto,
            estoque_atual: prodSeed.estoqueAtual,
            estoque_cheio: prodSeed.estoqueCheio,
            estoque_vazio: prodSeed.estoqueVazio,
            estoque_minimo: prodSeed.estoqueMinimo,
            permite_venda_casco: prodSeed.permiteVendaCasco,
            mais_utilizado: true,
          },
        ]);
      }

      await ctx.syncSupabaseAuthUser(email, senha, {
        nome: novoAdmin.nome,
        empresaId: novaEmpresa.id,
        perfil: 'ADMIN',
        cargo: novoAdmin.cargo,
      });

      await ctx.registrarAuditLog({
        empresaId: novaEmpresa.id,
        usuarioId: novoAdmin.id,
        usuarioNome: novoAdmin.nome,
        acao: 'CADASTRO_SELF_SERVICE',
        entidade: 'empresas',
        entidadeId: novaEmpresa.id,
        detalhes: { plano, slug, proximoVencimento, modulosAtivos },
        ip: req.ip,
      });

      const tokenJwt = ctx.gerarTokenJwt(
        {
          userId: novoAdmin.id,
          empresaId: novaEmpresa.id,
          perfil: novoAdmin.perfil,
          login: novoAdmin.login,
          tokenVersion: 1,
        },
        7 * 24 * 3600
      );

      res.status(201).json({
        sucesso: true,
        mensagem: 'Conta criada com sucesso! Você ganhou 14 dias de teste grátis.',
        usuario: ctx.sanitizarUsuarioSaida(ctx.enrichUsuarioWithRoles(novoAdmin)),
        empresa: novaEmpresa,
        token: tokenJwt,
      });
    } catch (err: any) {
      console.error('[Cadastro Grátis] Erro:', err);
      res.status(500).json({ error: err?.message || 'Erro interno ao criar conta grátis.' });
    }
  });

  // --------------------------------------------------------------------------
  // 2. RECUPERAÇÃO DE SENHA COMPLETA & LOGOUT
  // --------------------------------------------------------------------------
  app.post('/api/auth/esqueci-senha', async (req: Request, res: Response) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Informe um e-mail válido para recuperação.' });
    }

    try {
      await ctx.ensureInitialSync();
      const usrs = await ctx.getFreshUsuarios();
      const user = usrs.find(
        (u) =>
          u.ativo &&
          ((u.email && u.email.toLowerCase().trim() === email) ||
            (u.login && u.login.toLowerCase().trim() === email))
      );

      let tokenDesenvolvimento: string | undefined;
      if (user) {
        const rawToken = crypto.randomBytes(24).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        const expiraEm = new Date(Date.now() + 60 * 60 * 1000).toISOString();

        (user as any).resetTokenHash = tokenHash;
        (user as any).resetTokenExpiraEm = expiraEm;

        const sb = ctx.getSupabase();
        if (sb) {
          await sb
            .from('usuarios')
            .update({
              reset_token_hash: tokenHash,
              reset_token_expira_em: expiraEm,
            })
            .eq('id', user.id);

          const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
          const resetUrl = `${appUrl}/?reset_token=${rawToken}`;

          try {
            await sb.auth.resetPasswordForEmail(email, { redirectTo: resetUrl });
          } catch {
            // Se o e-mail ainda não existir no Supabase Auth, seguimos com token próprio gravado em delivery.usuarios
          }

          if (process.env.RESEND_API_KEY) {
            try {
              await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
                },
                body: JSON.stringify({
                  from: process.env.EMAIL_FROM || 'MoveDelivery <noreply@movedelivery.com.br>',
                  to: [email],
                  subject: 'Redefinição de senha - MoveDelivery',
                  html: `<p>Olá <strong>${user.nome}</strong>,</p><p>Recebemos uma solicitação para redefinir sua senha.</p><p><a href="${resetUrl}">Clique aqui para definir uma nova senha</a></p><p>Ou utilize o código de recuperação: <code>${rawToken}</code></p><p>Este código expira em 1 hora.</p>`,
                }),
              });
            } catch (mailErr: any) {
              console.warn('[Resend] Aviso ao enviar email de recuperação:', mailErr?.message || mailErr);
            }
          }
        }

        if (process.env.NODE_ENV !== 'production') {
          tokenDesenvolvimento = rawToken;
        }

        await ctx.registrarAuditLog({
          empresaId: user.empresaId || undefined,
          usuarioId: user.id,
          usuarioNome: user.nome,
          acao: 'SOLICITAR_RESET_SENHA',
          entidade: 'usuarios',
          entidadeId: user.id,
          detalhes: { email, expiraEm },
          ip: req.ip,
        });
      }

      res.json({
        sucesso: true,
        mensagem: `Se o e-mail ${email} estiver cadastrado, enviamos as instruções e o link (?reset_token=...) para redefinição de senha (válido por 1 hora).`,
        ...(tokenDesenvolvimento ? { tokenDesenvolvimento } : {}),
      });
    } catch (err: any) {
      console.error('[Auth] Erro em esqueci-senha:', err);
      res.status(500).json({ error: 'Erro interno ao processar recuperação de senha.' });
    }
  });

  app.post('/api/auth/redefinir-senha', async (req: Request, res: Response) => {
    const token = String(req.body?.token || req.body?.reset_token || '').trim();
    const novaSenha = String(req.body?.novaSenha || req.body?.senha || '').trim();

    if (!token) {
      return res.status(400).json({ error: 'Informe o token/código de recuperação recebido.' });
    }
    if (novaSenha.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve conter no mínimo 6 caracteres.' });
    }

    try {
      await ctx.ensureInitialSync();
      const usrs = await ctx.getFreshUsuarios();
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

      let user = usrs.find((u: any) => u.resetTokenHash === tokenHash);
      const sb = ctx.getSupabase();

      if (!user && sb) {
        const { data: row } = await sb
          .from('usuarios')
          .select('*')
          .eq('reset_token_hash', tokenHash)
          .maybeSingle();
        if (row) {
          user = usrs.find((u) => u.id === row.id);
          if (user) {
            (user as any).resetTokenHash = row.reset_token_hash;
            (user as any).resetTokenExpiraEm = row.reset_token_expira_em;
          }
        }
      }

      if (!user) {
        return res.status(400).json({ error: 'Token de recuperação inválido ou já utilizado.' });
      }
      if (!user.ativo) {
        return res.status(403).json({ error: 'Esta conta de usuário está desativada.' });
      }

      const expiraStr = (user as any).resetTokenExpiraEm;
      if (!expiraStr || Date.parse(expiraStr) <= Date.now()) {
        return res.status(400).json({ error: 'Token de recuperação expirado. Solicite um novo link.' });
      }

      const nextTokenVersion = Number((user as any).tokenVersion || 1) + 1;
      user.senha = ctx.hashSenha(novaSenha);
      (user as any).tokenVersion = nextTokenVersion;
      (user as any).resetTokenHash = null;
      (user as any).resetTokenExpiraEm = null;

      if (sb) {
        const { error: errUpd } = await sb
          .from('usuarios')
          .update({
            senha: user.senha,
            token_version: nextTokenVersion,
            reset_token_hash: null,
            reset_token_expira_em: null,
          })
          .eq('id', user.id);
        if (errUpd) {
          return res.status(500).json({ error: 'Não foi possível salvar a nova senha no banco.' });
        }
      }

      await ctx.syncSupabaseAuthUser(user.email || user.login, novaSenha, {
        nome: user.nome,
        empresaId: user.empresaId,
        perfil: user.perfil,
        cargo: user.cargo,
      });

      await ctx.registrarAuditLog({
        empresaId: user.empresaId || undefined,
        usuarioId: user.id,
        usuarioNome: user.nome,
        acao: 'REDEFINIR_SENHA',
        entidade: 'usuarios',
        entidadeId: user.id,
        ip: req.ip,
      });

      res.json({
        sucesso: true,
        mensagem: 'Senha redefinida com sucesso! Você já pode entrar com sua nova senha.',
      });
    } catch (err: any) {
      console.error('[Auth] Erro em redefinir-senha:', err);
      res.status(500).json({ error: 'Erro interno ao redefinir senha.' });
    }
  });

  app.post('/api/auth/logout', async (req: any, res: Response) => {
    try {
      const user = req.user as (Usuario & { tokenVersion?: number }) | undefined;
      if (!user) {
        return res.status(401).json({ error: 'Sessão não autenticada.' });
      }

      const nextVersion = Number(user.tokenVersion || 1) + 1;
      user.tokenVersion = nextVersion;

      const sb = ctx.getSupabase();
      if (sb) {
        await sb.from('usuarios').update({ token_version: nextVersion }).eq('id', user.id);
      }

      await ctx.registrarAuditLog({
        empresaId: user.empresaId || undefined,
        usuarioId: user.id,
        usuarioNome: user.nome,
        acao: 'LOGOUT',
        entidade: 'usuarios',
        entidadeId: user.id,
        ip: req.ip,
      });

      res.json({ sucesso: true });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao encerrar sessão.' });
    }
  });

  // Troca rápida de sessão pelo painel de Usuários (ADMIN / SUPER_ADMIN)
  app.post('/api/usuarios/:id/assumir-sessao', async (req: any, res: Response) => {
    try {
      if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && !req.user?.permissoes?.gerenciarUsuarios) {
        return res.status(403).json({ error: 'Apenas administradores podem assumir a sessão de outro usuário.' });
      }
      const usrs = await ctx.getFreshUsuarios();
      const targetEmpId = ctx.getTargetEmpresaId(req);
      const alvo = usrs.find((u) => u.id === req.params.id);
      if (!alvo) return res.status(404).json({ error: 'Usuário não encontrado.' });
      if (!req.isSuperAdmin && !ctx.belongsToTenant(alvo.empresaId, targetEmpId)) {
        return res.status(403).json({ error: 'Acesso negado a usuário de outra empresa.' });
      }
      if (!alvo.ativo) {
        return res.status(400).json({ error: 'Não é possível assumir sessão de usuário inativo.' });
      }
      if (alvo.perfil === 'SUPER_ADMIN' && !req.isSuperAdmin) {
        return res.status(403).json({ error: 'Operação não permitida.' });
      }
      if (alvo.perfil === 'ADMIN' && !req.isSuperAdmin && req.user?.perfil !== 'ADMIN') {
        return res.status(403).json({ error: 'Apenas o proprietário (ADMIN) pode assumir a sessão de outro ADMIN.' });
      }

      const tokenJwt = ctx.gerarTokenJwt({
        userId: alvo.id,
        empresaId: alvo.empresaId || undefined,
        perfil: alvo.perfil,
        login: alvo.login,
        tokenVersion: Number((alvo as any).tokenVersion || 1),
      });

      await ctx.registrarAuditLog({
        empresaId: alvo.empresaId || targetEmpId || undefined,
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: 'ASSUMIR_SESSAO',
        entidade: 'usuarios',
        entidadeId: alvo.id,
        detalhes: { alvoNome: alvo.nome, alvoPerfil: alvo.perfil },
        ip: req.ip,
      });

      res.json({
        sucesso: true,
        usuario: ctx.sanitizarUsuarioSaida(ctx.enrichUsuarioWithRoles(alvo)),
        token: tokenJwt,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao assumir sessão.' });
    }
  });

  // --------------------------------------------------------------------------
  // 3. PORTAL DE FATURAS & CHECKOUT SAAS (TENANT + SUPERADMIN + DUNNING)
  // --------------------------------------------------------------------------
  app.get('/api/meu-plano/faturas', async (req: any, res: Response) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && req.user?.perfil !== 'GERENTE') {
      return res.status(403).json({ error: 'Apenas administradores ou gerentes podem visualizar faturas.' });
    }
    const empId = ctx.getTargetEmpresaId(req);
    if (!empId) return res.status(400).json({ error: 'Empresa não identificada.' });

    const todas = await syncFaturasSaas(ctx);
    const daEmpresa = todas
      .filter((f) => f.empresaId === empId)
      .sort((a, b) => b.vencimento.localeCompare(a.vencimento));
    res.json(daEmpresa);
  });

  app.post('/api/meu-plano/faturas/gerar', async (req: any, res: Response) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && req.user?.perfil !== 'GERENTE') {
      return res.status(403).json({ error: 'Apenas administradores ou gerentes podem gerar faturas.' });
    }
    const empId = ctx.getTargetEmpresaId(req);
    if (!empId) return res.status(400).json({ error: 'Empresa não identificada.' });

    const emps = await ctx.getFreshEmpresas();
    const emp = emps.find((e) => e.id === empId);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada.' });

    const todas = await syncFaturasSaas(ctx);
    const agora = new Date();
    const competencia = String(req.body?.competencia || agora.toISOString().slice(0, 7)).slice(0, 20);
    const forcarNova = Boolean(req.body?.forcarNova);

    if (!forcarNova) {
      const existente = todas.find(
        (f) => f.empresaId === emp.id && f.competencia === competencia && f.status !== 'CANCELADA'
      );
      if (existente) {
        return res.json({ sucesso: true, fatura: existente, existente: true });
      }
    }

    const contratados = obterModulosContratadosPermanentes(emp);
    const valorCalculado = Number(emp.valorMensalidade) > 0
      ? Number(emp.valorMensalidade)
      : calcularValorSugeridoModulos(contratados);
    const valorBody = req.body?.valor !== undefined ? Number(req.body.valor) : NaN;
    const valorFinal = Number.isFinite(valorBody) && valorBody > 0 ? valorBody : valorCalculado;
    const vencimento = String(req.body?.vencimento || emp.proximoVencimento || addDaysIsoDate(agora, 3)).slice(0, 10);

    const novaFatura: FaturaSaas = {
      id: `fat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      empresaId: emp.id,
      empresaNome: emp.nomeFantasia || emp.razaoSocial,
      competencia,
      valor: Number(valorFinal.toFixed(2)),
      vencimento,
      status: 'PENDENTE',
      metodoPagamento: 'PIX',
      criadoEm: agora.toISOString(),
    };

    ctx.getState().faturasSaas.unshift(novaFatura);
    await persistirFaturaSaas(ctx, novaFatura);

    await ctx.registrarAuditLog({
      empresaId: emp.id,
      usuarioId: req.user?.id,
      usuarioNome: req.user?.nome,
      acao: 'GERAR_FATURA_SAAS',
      entidade: 'faturas_saas',
      entidadeId: novaFatura.id,
      detalhes: { competencia, valor: novaFatura.valor, vencimento },
      ip: req.ip,
    });

    res.status(201).json({ sucesso: true, fatura: novaFatura });
  });

  app.post('/api/meu-plano/faturas/:id/pagar-pix', async (req: any, res: Response) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && req.user?.perfil !== 'GERENTE') {
      return res.status(403).json({ error: 'Apenas administradores ou gerentes podem gerar cobrança PIX.' });
    }
    const empId = ctx.getTargetEmpresaId(req);
    if (!empId) return res.status(400).json({ error: 'Empresa não identificada.' });

    const todas = await syncFaturasSaas(ctx);
    const fatura = todas.find((f) => f.id === req.params.id);
    if (!fatura) return res.status(404).json({ error: 'Fatura não encontrada.' });
    if (!req.isSuperAdmin && !ctx.belongsToTenant(fatura.empresaId, empId)) {
      return res.status(403).json({ error: 'Acesso negado a fatura de outra empresa.' });
    }
    if (fatura.status === 'PAGA') {
      return res.status(409).json({ error: 'Esta fatura já foi paga.' });
    }

    const emps = await ctx.getFreshEmpresas();
    const emp = emps.find((e) => e.id === fatura.empresaId);
    if (!emp) return res.status(404).json({ error: 'Empresa da fatura não encontrada.' });

    let qrCodeBase64: string | undefined;
    let provedor = 'PIX_DIRETO';

    const asaas = await criarCobrancaPixAsaas({ ctx, empresa: emp, fatura });
    if (asaas) {
      fatura.externalId = asaas.externalId;
      fatura.pixCopiaCola = asaas.pixCopiaCola;
      qrCodeBase64 = asaas.qrCodeBase64;
      provedor = 'ASAAS';
    } else if (!fatura.pixCopiaCola) {
      const chavePix = (process.env.SAAS_PIX_KEY || 'movedelivery@pix.com.br').trim();
      const nomeRecebedor = (process.env.SAAS_PIX_RECEBEDOR || 'MOVEDELIVERY SAAS').trim();
      const cidadeRecebedor = (process.env.SAAS_PIX_CIDADE || 'SAO PAULO').trim();
      fatura.pixCopiaCola = gerarPayloadPixSaas({
        chavePix,
        nomeRecebedor,
        cidade: cidadeRecebedor,
        valor: fatura.valor,
        txid: fatura.id,
      });
      fatura.externalId = fatura.externalId || `pix_${Date.now()}`;
    }

    fatura.metodoPagamento = 'PIX';
    await persistirFaturaSaas(ctx, fatura);

    await ctx.registrarAuditLog({
      empresaId: emp.id,
      usuarioId: req.user?.id,
      usuarioNome: req.user?.nome,
      acao: 'GERAR_PIX_FATURA_SAAS',
      entidade: 'faturas_saas',
      entidadeId: fatura.id,
      detalhes: { provedor, valor: fatura.valor, externalId: fatura.externalId },
      ip: req.ip,
    });

    res.json({
      sucesso: true,
      provedor,
      fatura,
      pixCopiaCola: fatura.pixCopiaCola,
      qrCodeBase64,
    });
  });

  app.get('/api/superadmin/faturas', ctx.requireSuperAdmin, async (req: any, res: Response) => {
    const todas = await syncFaturasSaas(ctx);
    const filtroEmp = req.query?.empresaId ? String(req.query.empresaId) : '';
    const filtroStatus = req.query?.status ? String(req.query.status).toUpperCase() : '';

    const filtradas = todas
      .filter((f) => (!filtroEmp || f.empresaId === filtroEmp) && (!filtroStatus || f.status === filtroStatus))
      .sort((a, b) => b.vencimento.localeCompare(a.vencimento));

    const resumo = {
      totalRecebido: todas.filter((f) => f.status === 'PAGA').reduce((acc, f) => acc + f.valor, 0),
      totalPendente: todas.filter((f) => f.status === 'PENDENTE').reduce((acc, f) => acc + f.valor, 0),
      totalAtrasado: todas.filter((f) => f.status === 'ATRASADA').reduce((acc, f) => acc + f.valor, 0),
      qtdAtrasadas: todas.filter((f) => f.status === 'ATRASADA').length,
      qtdPendentes: todas.filter((f) => f.status === 'PENDENTE').length,
    };

    res.json({ faturas: filtradas, resumo });
  });

  app.post('/api/superadmin/faturas/:id/confirmar', ctx.requireSuperAdmin, async (req: any, res: Response) => {
    const todas = await syncFaturasSaas(ctx);
    const fatura = todas.find((f) => f.id === req.params.id);
    if (!fatura) return res.status(404).json({ error: 'Fatura não encontrada.' });
    if (fatura.status === 'PAGA') {
      return res.status(409).json({ error: 'Esta fatura já está marcada como paga.' });
    }

    const emps = await ctx.getFreshEmpresas();
    const emp = emps.find((e) => e.id === fatura.empresaId);
    if (!emp) return res.status(404).json({ error: 'Empresa da fatura não encontrada.' });

    const agora = new Date();
    const agoraIso = agora.toISOString();
    fatura.status = 'PAGA';
    fatura.pagoEm = agoraIso;
    await persistirFaturaSaas(ctx, fatura);

    // Renova proximoVencimento (+30 dias a partir do maior entre hoje e vencimento atual)
    const baseRenovacaoMs = emp.proximoVencimento
      ? Math.max(agora.getTime(), Date.parse(emp.proximoVencimento) || agora.getTime())
      : agora.getTime();
    emp.status = 'ATIVO';
    emp.assinaturaStatus = 'ATIVA';
    emp.proximoVencimento = addDaysIsoDate(new Date(baseRenovacaoMs), 30);
    emp.ultimoAcesso = agoraIso;

    // Se houver solicitação de upgrade/alteração pendente, aplica automaticamente na confirmação
    const state = ctx.getState();
    const solicitacaoId = req.body?.solicitacaoUpgradeId;
    const solPendente: SolicitacaoUpgrade | undefined = solicitacaoId
      ? state.solicitacoesUpgrade.find((s) => s.id === solicitacaoId && s.empresaId === emp.id && s.status === 'PENDENTE')
      : state.solicitacoesUpgrade.find((s) => s.empresaId === emp.id && s.status === 'PENDENTE');

    let upgradeAplicado = false;
    if (solPendente) {
      const novosModulos = normalizarModulosComDependencias(solPendente.modulosDesejados);
      emp.modulosAtivos = novosModulos;
      if (solPendente.planoDesejado && PLANOS_PRESETS[solPendente.planoDesejado]) {
        emp.plano = solPendente.planoDesejado;
        emp.limiteUsuarios = PLANOS_PRESETS[solPendente.planoDesejado].limiteUsuarios;
        emp.limitePedidosMes = PLANOS_PRESETS[solPendente.planoDesejado].limitePedidosMes;
      }
      if (solPendente.valorEstimado > 0) {
        emp.valorMensalidade = solPendente.valorEstimado;
      }
      solPendente.status = 'APROVADA';
      solPendente.motivoDecisao = 'Aplicado automaticamente na confirmação do pagamento da fatura.';
      solPendente.decididoEm = agoraIso;
      upgradeAplicado = true;
    }

    const sb = ctx.getSupabase();
    if (sb) {
      await sb
        .from('empresas')
        .update({
          status: emp.status,
          assinatura_status: emp.assinaturaStatus,
          proximo_vencimento: emp.proximoVencimento,
          plano: emp.plano,
          limite_usuarios: emp.limiteUsuarios,
          limite_pedidos_mes: emp.limitePedidosMes,
          valor_mensalidade: emp.valorMensalidade,
          modulos_ativos: emp.modulosAtivos,
          ultimo_acesso: emp.ultimoAcesso,
        })
        .eq('id', emp.id);

      await ctx.sincronizarEmpresaModulosSupabase(
        emp.id,
        obterModulosContratadosPermanentes(emp),
        'PLANO',
        emp
      );

      if (solPendente) {
        await sb
          .from('solicitacoes_upgrade')
          .update({
            status: solPendente.status,
            motivo_decisao: solPendente.motivoDecisao,
            decidido_em: solPendente.decididoEm,
          })
          .eq('id', solPendente.id);
      }
    }

    await ctx.registrarAuditLog({
      empresaId: emp.id,
      usuarioId: req.user?.id,
      usuarioNome: req.user?.nome,
      acao: 'CONFIRMAR_FATURA_SAAS',
      entidade: 'faturas_saas',
      entidadeId: fatura.id,
      detalhes: {
        valor: fatura.valor,
        proximoVencimento: emp.proximoVencimento,
        upgradeAplicado,
      },
      ip: req.ip,
    });

    res.json({ sucesso: true, fatura, empresa: emp, upgradeAplicado });
  });

  app.post('/api/superadmin/dunning-verificar', ctx.requireSuperAdmin, async (req: any, res: Response) => {
    try {
      const diasCarencia = Math.max(0, Number(req.body?.diasCarencia ?? 5));
      const suspenderAposCarencia = req.body?.suspenderAposCarencia !== false;
      const agora = new Date();
      const hojeStr = agora.toISOString().slice(0, 10);

      const [emps, faturas] = await Promise.all([ctx.getFreshEmpresas(), syncFaturasSaas(ctx)]);
      const sb = ctx.getSupabase();

      let faturasMarcadasAtrasadas = 0;
      let empresasEmAtraso = 0;
      let empresasSuspensas = 0;
      const detalhes: Array<{ empresaId: string; empresaNome: string; acao: string; diasAtraso: number }> = [];

      for (const f of faturas) {
        if (f.status === 'PENDENTE' && f.vencimento.slice(0, 10) < hojeStr) {
          f.status = 'ATRASADA';
          faturasMarcadasAtrasadas += 1;
          await persistirFaturaSaas(ctx, f);
        }
      }

      for (const emp of emps) {
        const atrasadasEmp = faturas.filter((f) => f.empresaId === emp.id && f.status === 'ATRASADA');
        let maxDiasAtraso = 0;

        for (const f of atrasadasEmp) {
          const diff = Math.floor((agora.getTime() - Date.parse(`${f.vencimento.slice(0, 10)}T00:00:00Z`)) / 86400000);
          if (diff > maxDiasAtraso) maxDiasAtraso = diff;
        }

        if (maxDiasAtraso === 0 && emp.proximoVencimento && emp.proximoVencimento.slice(0, 10) < hojeStr) {
          const diff = Math.floor(
            (agora.getTime() - Date.parse(`${emp.proximoVencimento.slice(0, 10)}T00:00:00Z`)) / 86400000
          );
          if (diff > 0) maxDiasAtraso = diff;
        }

        if (maxDiasAtraso <= 0) continue;

        if (suspenderAposCarencia && maxDiasAtraso > diasCarencia) {
          if (emp.assinaturaStatus !== 'SUSPENSA' || emp.status !== 'BLOQUEADO') {
            emp.assinaturaStatus = 'SUSPENSA';
            emp.status = 'BLOQUEADO';
            empresasSuspensas += 1;
            detalhes.push({
              empresaId: emp.id,
              empresaNome: emp.nomeFantasia,
              acao: 'SUSPENSA_E_BLOQUEADA',
              diasAtraso: maxDiasAtraso,
            });
            if (sb) {
              await sb
                .from('empresas')
                .update({ assinatura_status: 'SUSPENSA', status: 'BLOQUEADO' })
                .eq('id', emp.id);
            }
          }
        } else if (emp.assinaturaStatus !== 'ATRASADA' && emp.status !== 'BLOQUEADO') {
          emp.assinaturaStatus = 'ATRASADA';
          empresasEmAtraso += 1;
          detalhes.push({
            empresaId: emp.id,
            empresaNome: emp.nomeFantasia,
            acao: 'MARCADA_ATRASADA',
            diasAtraso: maxDiasAtraso,
          });
          if (sb) {
            await sb.from('empresas').update({ assinatura_status: 'ATRASADA' }).eq('id', emp.id);
          }
        }
      }

      await ctx.registrarAuditLog({
        usuarioId: req.user?.id,
        usuarioNome: req.user?.nome,
        acao: 'DUNNING_VERIFICAR',
        entidade: 'faturas_saas',
        detalhes: {
          diasCarencia,
          suspenderAposCarencia,
          faturasMarcadasAtrasadas,
          empresasEmAtraso,
          empresasSuspensas,
        },
        ip: req.ip,
      });

      res.json({
        sucesso: true,
        faturasMarcadasAtrasadas,
        empresasEmAtraso,
        empresasSuspensas,
        detalhes,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao executar verificação de inadimplência.' });
    }
  });

  // Métricas reais do Painel SuperAdmin (pedidos reais, MRR líquido, conversão de trials)
  app.get('/api/superadmin/metricas', ctx.requireSuperAdmin, async (_req: any, res: Response) => {
    try {
      const [emps, peds, faturas] = await Promise.all([
        ctx.getFreshEmpresas(),
        ctx.getFreshPedidos(),
        syncFaturasSaas(ctx),
      ]);

      const pedidosPorEmpresa: Record<string, number> = {};
      for (const p of peds) {
        if (p.status === 'CANCELADO') continue;
        const eid = p.empresaId || 'emp1';
        pedidosPorEmpresa[eid] = (pedidosPorEmpresa[eid] || 0) + 1;
      }

      const totalPedidosRealizados = Object.values(pedidosPorEmpresa).reduce((acc, v) => acc + v, 0);
      const mrrBruto = emps
        .filter((e) => e.status === 'ATIVO')
        .reduce((acc, e) => acc + Number(e.valorMensalidade || 0), 0);
      const mrrLiquido = emps
        .filter(
          (e) =>
            e.status === 'ATIVO' &&
            e.assinaturaStatus !== 'TRIAL' &&
            e.assinaturaStatus !== 'SUSPENSA'
        )
        .reduce((acc, e) => acc + Number(e.valorMensalidade || 0), 0);

      const empresasComTrial = emps.filter(
        (e) =>
          e.assinaturaStatus === 'TRIAL' ||
          Boolean(e.configuracoes?.modulosTrials && Object.keys(e.configuracoes.modulosTrials).length > 0) ||
          (e.observacoes || '').toLowerCase().includes('trial')
      );
      const trialsConvertidos = emps.filter((e) => {
        const teveTrialMod =
          e.configuracoes?.modulosTrials &&
          Object.values(e.configuracoes.modulosTrials).some((t) => Boolean(t?.convertidoEm));
        const trialEmpresaConvertida =
          (e.observacoes || '').toLowerCase().includes('trial') && e.assinaturaStatus === 'ATIVA';
        return Boolean(teveTrialMod || trialEmpresaConvertida);
      }).length;
      const taxaConversaoTrials =
        empresasComTrial.length > 0
          ? Math.round((trialsConvertidos / empresasComTrial.length) * 100)
          : 0;

      res.json({
        totalPedidosRealizados,
        pedidosPorEmpresa,
        mrrBruto,
        mrrLiquido,
        trialsAtivos: emps.filter((e) => e.assinaturaStatus === 'TRIAL').length,
        trialsConvertidos,
        taxaConversaoTrials,
        faturasAtrasadas: faturas.filter((f) => f.status === 'ATRASADA').length,
        faturasPendentes: faturas.filter((f) => f.status === 'PENDENTE').length,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Erro ao calcular métricas SaaS.' });
    }
  });

  // --------------------------------------------------------------------------
  // 4. RBAC CUSTOMIZADO POR TENANT & TRILHA DE AUDITORIA
  // --------------------------------------------------------------------------
  app.get('/api/permissoes/perfil-templates', async (req: any, res: Response) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && req.user?.perfil !== 'GERENTE' && !req.user?.permissoes?.gerenciarUsuarios) {
      return res.status(403).json({ error: 'Sem permissão para consultar templates de permissão.' });
    }
    const empId = ctx.getTargetEmpresaId(req);
    const emps = await ctx.getFreshEmpresas();
    const emp = empId ? emps.find((e) => e.id === empId) : emps[0];

    let customizados: Partial<Record<PerfilUsuario, Partial<PermissoesUsuario>>> =
      emp?.permissoesCustomPerfil || {};

    const sb = ctx.getSupabase();
    if (sb && emp) {
      try {
        const { data } = await sb
          .from('empresas')
          .select('permissoes_custom_perfil')
          .eq('id', emp.id)
          .maybeSingle();
        if (data?.permissoes_custom_perfil && typeof data.permissoes_custom_perfil === 'object') {
          customizados = data.permissoes_custom_perfil;
          emp.permissoesCustomPerfil = customizados;
        }
      } catch {
        // segue com memória
      }
    }

    const efetivos: Record<PerfilUsuario, PermissoesUsuario> = {
      SUPER_ADMIN: { ...DEFAULT_PERMISSOES_PERFIL.SUPER_ADMIN },
      ADMIN: { ...DEFAULT_PERMISSOES_PERFIL.ADMIN, ...(customizados.ADMIN || {}) },
      GERENTE: { ...DEFAULT_PERMISSOES_PERFIL.GERENTE, ...(customizados.GERENTE || {}) },
      ATENDENTE_PDV: { ...DEFAULT_PERMISSOES_PERFIL.ATENDENTE_PDV, ...(customizados.ATENDENTE_PDV || {}) },
      ENTREGADOR: { ...DEFAULT_PERMISSOES_PERFIL.ENTREGADOR, ...(customizados.ENTREGADOR || {}) },
    };

    res.json({
      empresaId: emp?.id || null,
      empresaNome: emp?.nomeFantasia || 'Plataforma Global',
      padroes: DEFAULT_PERMISSOES_PERFIL,
      customizados,
      efetivos,
    });
  });

  app.put('/api/permissoes/perfil-templates', async (req: any, res: Response) => {
    if (!req.isSuperAdmin && req.user?.perfil !== 'ADMIN' && !req.user?.permissoes?.gerenciarUsuarios) {
      return res.status(403).json({ error: 'Apenas administradores podem customizar templates de permissões.' });
    }
    const empId = ctx.getTargetEmpresaId(req);
    if (!empId) return res.status(400).json({ error: 'Empresa alvo não identificada.' });

    const emps = await ctx.getFreshEmpresas();
    const emp = emps.find((e) => e.id === empId);
    if (!emp) return res.status(404).json({ error: 'Empresa não encontrada.' });

    const payload = (req.body?.permissoesCustomPerfil || req.body?.customizados || {}) as Partial<
      Record<PerfilUsuario, Partial<PermissoesUsuario>>
    >;

    const podeEditarAdminTemplate = req.isSuperAdmin || req.user?.perfil === 'ADMIN';
    if (payload.ADMIN && !podeEditarAdminTemplate) {
      return res.status(403).json({ error: 'Apenas o proprietário (ADMIN) pode alterar as permissões do perfil ADMIN.' });
    }

    const perfisEditaveis: PerfilUsuario[] = podeEditarAdminTemplate
      ? ['ADMIN', 'GERENTE', 'ATENDENTE_PDV', 'ENTREGADOR']
      : ['GERENTE', 'ATENDENTE_PDV', 'ENTREGADOR'];
    const sanitizado: Partial<Record<PerfilUsuario, Partial<PermissoesUsuario>>> = {};
    if (!podeEditarAdminTemplate && emp.permissoesCustomPerfil?.ADMIN) {
      sanitizado.ADMIN = emp.permissoesCustomPerfil.ADMIN;
    }
    const chavesValidas = Object.keys(DEFAULT_PERMISSOES_PERFIL.ADMIN) as Array<keyof PermissoesUsuario>;

    for (const perfil of perfisEditaveis) {
      const bloco = payload[perfil];
      if (!bloco || typeof bloco !== 'object') continue;
      const cleanBloco: Partial<PermissoesUsuario> = {};
      for (const chave of chavesValidas) {
        if (typeof bloco[chave] === 'boolean') {
          cleanBloco[chave] = bloco[chave];
        }
      }
      if (Object.keys(cleanBloco).length > 0) {
        sanitizado[perfil] = cleanBloco;
      }
    }

    emp.permissoesCustomPerfil = sanitizado;

    const sb = ctx.getSupabase();
    if (sb) {
      const { error } = await sb
        .from('empresas')
        .update({ permissoes_custom_perfil: sanitizado })
        .eq('id', emp.id);
      if (error) {
        return res.status(500).json({ error: `Erro ao gravar templates no Supabase: ${error.message}` });
      }
    }

    await ctx.registrarAuditLog({
      empresaId: emp.id,
      usuarioId: req.user?.id,
      usuarioNome: req.user?.nome,
      acao: 'ATUALIZAR_TEMPLATES_PERMISSOES',
      entidade: 'empresas',
      entidadeId: emp.id,
      detalhes: { perfisAlterados: Object.keys(sanitizado) },
      ip: req.ip,
    });

    res.json({
      sucesso: true,
      empresaId: emp.id,
      permissoesCustomPerfil: sanitizado,
    });
  });

  app.get('/api/auditoria/logs', async (req: any, res: Response) => {
    if (
      !req.isSuperAdmin &&
      req.user?.perfil !== 'ADMIN' &&
      req.user?.perfil !== 'GERENTE' &&
      !req.user?.permissoes?.gerenciarUsuarios
    ) {
      return res.status(403).json({ error: 'Sem permissão para consultar a trilha de auditoria.' });
    }

    const empId = req.isSuperAdmin
      ? (req.query?.empresaId ? String(req.query.empresaId).trim() : ctx.getTargetEmpresaId(req))
      : ctx.getTargetEmpresaId(req);

    const entidade = req.query?.entidade ? String(req.query.entidade).trim().toLowerCase() : '';
    const acao = req.query?.acao ? String(req.query.acao).trim().toLowerCase() : '';
    const busca = req.query?.busca ? String(req.query.busca).trim().toLowerCase() : '';
    const limit = Math.min(500, Math.max(10, Number(req.query?.limit || 150)));

    const state = ctx.getState();
    const sb = ctx.getSupabase();
    if (sb) {
      try {
        let query = sb.from('audit_logs').select('*').order('criado_em', { ascending: false }).limit(limit);
        if (empId) {
          query = query.eq('empresa_id', empId);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data)) {
          const mapped = data.map(mapAuditFromDb);
          const ids = new Set(mapped.map((m) => m.id));
          state.auditLogs.splice(
            0,
            state.auditLogs.length,
            ...mapped,
            ...state.auditLogs.filter((a) => !ids.has(a.id))
          );
        }
      } catch {
        // segue com memória
      }
    }

    const filtrados = state.auditLogs
      .filter((log) => {
        if (empId && log.empresaId && log.empresaId !== empId) return false;
        if (!req.isSuperAdmin && empId && !log.empresaId) return false;
        if (entidade && log.entidade.toLowerCase() !== entidade) return false;
        if (acao && !log.acao.toLowerCase().includes(acao)) return false;
        if (busca) {
          const txt = `${log.acao} ${log.entidade} ${log.usuarioNome || ''} ${log.entidadeId || ''} ${JSON.stringify(log.detalhes || {})}`.toLowerCase();
          if (!txt.includes(busca)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime())
      .slice(0, limit);

    res.json(filtrados);
  });
}
