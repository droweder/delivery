import type { Empresa, ModuloSistema, PlanoEmpresa, TrialModuloResumo } from '../types.js';

export interface ModuloCatalogoItem {
  codigo: ModuloSistema;
  nome: string;
  nomeCurto: string;
  descricao: string;
  categoria: 'CORE' | 'OPERACAO' | 'VERTICAL' | 'GESTAO' | 'INTEGRACAO';
  precoMensalSugerido: number;
  obrigatorio: boolean;
  dependencias: ModuloSistema[];
}

export const VALOR_BASE_CORE = 79;
export const DIAS_TRIAL_PADRAO = 7;

export const CATALOGO_MODULOS: ModuloCatalogoItem[] = [
  {
    codigo: 'core_pdv',
    nome: 'Core — PDV & Cadastros Base',
    nomeCurto: 'Core PDV',
    descricao: 'Frente de caixa (balcão), catálogo de produtos, clientes, formas de pagamento, impressão térmica e usuários.',
    categoria: 'CORE',
    precoMensalSugerido: 0,
    obrigatorio: true,
    dependencias: [],
  },
  {
    codigo: 'estoque',
    nome: 'Estoque & Movimentações',
    nomeCurto: 'Estoque',
    descricao: 'Saldos de mercadorias e matérias-primas, alertas de estoque mínimo e histórico de entradas/saídas.',
    categoria: 'OPERACAO',
    precoMensalSugerido: 49,
    obrigatorio: false,
    dependencias: ['core_pdv'],
  },
  {
    codigo: 'delivery_rotas',
    nome: 'Delivery, Bairros & Expedição',
    nomeCurto: 'Delivery',
    descricao: 'Taxas por bairro, agendamento de entregas, painel Kanban de despacho, entregadores e notificações WhatsApp.',
    categoria: 'OPERACAO',
    precoMensalSugerido: 59,
    obrigatorio: false,
    dependencias: ['core_pdv'],
  },
  {
    codigo: 'app_entregador_gps',
    nome: 'App Entregador + Rastreamento GPS',
    nomeCurto: 'App Entregador',
    descricao: 'Interface mobile offline-first para entregadores, Web Push em tempo real, mapa ao vivo e histórico de rotas.',
    categoria: 'OPERACAO',
    precoMensalSugerido: 69,
    obrigatorio: false,
    dependencias: ['delivery_rotas'],
  },
  {
    codigo: 'acerto_financeiro',
    nome: 'Fechamento de Caixa, Fiado & DRE',
    nomeCurto: 'Financeiro & DRE',
    descricao: 'Conferência de caixa por entregador, controle/quitação de fiado, indicadores gerenciais e DRE.',
    categoria: 'GESTAO',
    precoMensalSugerido: 59,
    obrigatorio: false,
    dependencias: ['core_pdv'],
  },
  {
    codigo: 'vasilhames',
    nome: 'Gestão de Vasilhames & Cascos',
    nomeCurto: 'Vasilhames',
    descricao: 'Controle de retornáveis (P13, P45, 20L), venda recarga vs. completo, recolhimento e vale-casco por cliente.',
    categoria: 'VERTICAL',
    precoMensalSugerido: 49,
    obrigatorio: false,
    dependencias: ['estoque'],
  },
  {
    codigo: 'producao',
    nome: 'Produção & Fichas Técnicas (BOM)',
    nomeCurto: 'Produção',
    descricao: 'Ordens de produção, receita de ingredientes por produto e baixa automática de insumos consumidos.',
    categoria: 'VERTICAL',
    precoMensalSugerido: 69,
    obrigatorio: false,
    dependencias: ['estoque'],
  },
  {
    codigo: 'frota_jornadas',
    nome: 'Frota, RH, Turnos (KM/Troco) & OCR',
    nomeCurto: 'Frota & Turnos',
    descricao: 'Gestão de veículos e colaboradores, abertura/fechamento de turnos com odômetro/troco e leitura OCR por IA.',
    categoria: 'GESTAO',
    precoMensalSugerido: 59,
    obrigatorio: false,
    dependencias: ['delivery_rotas'],
  },
  {
    codigo: 'importador_erp',
    nome: 'Importador de Catálogo ERP',
    nomeCurto: 'Importador ERP',
    descricao: 'Importação em lote de produtos via planilhas CSV/Excel com mapeamento automático de colunas.',
    categoria: 'INTEGRACAO',
    precoMensalSugerido: 39,
    obrigatorio: false,
    dependencias: ['core_pdv'],
  },
];

export const TODOS_MODULOS: ModuloSistema[] = CATALOGO_MODULOS.map((m) => m.codigo);

const MODULOS_SET = new Set<string>(TODOS_MODULOS);

export const PLANOS_PRESETS: Record<
  PlanoEmpresa,
  { valorMensalidade: number; limiteUsuarios: number; limitePedidosMes: number; modulos: ModuloSistema[] }
> = {
  BASICO: {
    valorMensalidade: 99,
    limiteUsuarios: 5,
    limitePedidosMes: 1000,
    modulos: ['core_pdv', 'estoque', 'delivery_rotas'],
  },
  PRO: {
    valorMensalidade: 199,
    limiteUsuarios: 10,
    limitePedidosMes: 5000,
    modulos: ['core_pdv', 'estoque', 'delivery_rotas', 'app_entregador_gps', 'acerto_financeiro', 'vasilhames'],
  },
  ENTERPRISE: {
    valorMensalidade: 399,
    limiteUsuarios: 25,
    limitePedidosMes: 20000,
    modulos: [...TODOS_MODULOS],
  },
};

export function obterModuloCatalogo(codigo: ModuloSistema): ModuloCatalogoItem | undefined {
  return CATALOGO_MODULOS.find((m) => m.codigo === codigo);
}

/**
 * Garante que apenas módulos válidos permaneçam e adiciona transitivamente todas as dependências exigidas.
 */
export function normalizarModulosComDependencias(
  modulos: ModuloSistema[] | string[] | null | undefined
): ModuloSistema[] {
  const selecionados = new Set<ModuloSistema>(['core_pdv']);
  if (Array.isArray(modulos)) {
    for (const item of modulos) {
      if (typeof item === 'string' && MODULOS_SET.has(item)) {
        selecionados.add(item as ModuloSistema);
      }
    }
  }

  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const modCodigo of Array.from(selecionados)) {
      const def = obterModuloCatalogo(modCodigo);
      if (!def) continue;
      for (const dep of def.dependencias) {
        if (!selecionados.has(dep)) {
          selecionados.add(dep);
          mudou = true;
        }
      }
    }
  }

  return TODOS_MODULOS.filter((codigo) => selecionados.has(codigo));
}

/**
 * Remove um módulo e, em cascata, qualquer outro módulo que dependa dele.
 */
export function removerModuloComDependentes(
  modulos: ModuloSistema[],
  remover: ModuloSistema
): ModuloSistema[] {
  if (remover === 'core_pdv') {
    return normalizarModulosComDependencias(modulos);
  }

  const removidos = new Set<ModuloSistema>([remover]);
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const item of CATALOGO_MODULOS) {
      if (removidos.has(item.codigo)) continue;
      if (item.dependencias.some((dep) => removidos.has(dep))) {
        removidos.add(item.codigo);
        mudou = true;
      }
    }
  }

  const restantes = modulos.filter((m) => !removidos.has(m));
  return normalizarModulosComDependencias(restantes);
}

/**
 * Retorna os módulos contratados permanentemente (sem considerar trials temporários).
 * Empresas legadas sem `modulosAtivos` definido recebem todos os módulos.
 */
export function obterModulosContratadosPermanentes(
  empresa?: Pick<Empresa, 'modulosAtivos'> & { plano?: PlanoEmpresa } | null
): ModuloSistema[] {
  if (!empresa) return ['core_pdv'];
  if (!Array.isArray(empresa.modulosAtivos)) {
    const preset = empresa.plano ? PLANOS_PRESETS[empresa.plano] : undefined;
    return normalizarModulosComDependencias(preset ? preset.modulos : ['core_pdv']);
  }
  return normalizarModulosComDependencias(empresa.modulosAtivos);
}

/**
 * Retorna os trials vigentes (não expirados) que ainda não foram contratados permanentemente.
 */
export function obterTrialsAtivosEmpresa(
  empresa?: Pick<Empresa, 'modulosAtivos' | 'configuracoes'> | null,
  agoraMs = Date.now()
): TrialModuloResumo[] {
  const trialsMap = empresa?.configuracoes?.modulosTrials;
  if (!trialsMap || typeof trialsMap !== 'object') return [];

  const contratados = new Set(
    Array.isArray(empresa?.modulosAtivos) ? normalizarModulosComDependencias(empresa?.modulosAtivos) : TODOS_MODULOS
  );

  const ativos: TrialModuloResumo[] = [];
  for (const codigo of TODOS_MODULOS) {
    if (contratados.has(codigo)) continue;
    const reg = trialsMap[codigo];
    if (!reg?.validoAte) continue;
    const validoAteMs = Date.parse(reg.validoAte);
    if (!Number.isFinite(validoAteMs) || validoAteMs <= agoraMs) continue;
    ativos.push({
      moduloCodigo: codigo,
      iniciadoEm: reg.iniciadoEm || new Date(agoraMs).toISOString(),
      validoAte: reg.validoAte,
      diasRestantes: Math.max(1, Math.ceil((validoAteMs - agoraMs) / 86400000)),
    });
  }
  return ativos;
}

/**
 * Retorna os códigos de módulos cujo período de trial já expirou e ainda não foram contratados.
 */
export function obterTrialsExpiradosEmpresa(
  empresa?: Pick<Empresa, 'modulosAtivos' | 'configuracoes'> | null,
  agoraMs = Date.now()
): ModuloSistema[] {
  const trialsMap = empresa?.configuracoes?.modulosTrials;
  if (!trialsMap || typeof trialsMap !== 'object') return [];

  const contratados = new Set(
    Array.isArray(empresa?.modulosAtivos) ? normalizarModulosComDependencias(empresa?.modulosAtivos) : TODOS_MODULOS
  );

  const expirados: ModuloSistema[] = [];
  for (const codigo of TODOS_MODULOS) {
    if (contratados.has(codigo)) continue;
    const reg = trialsMap[codigo];
    if (!reg?.validoAte) continue;
    const validoAteMs = Date.parse(reg.validoAte);
    if (!Number.isFinite(validoAteMs) || validoAteMs <= agoraMs) {
      expirados.push(codigo);
    }
  }
  return expirados;
}

export function isModuloEmTrial(
  empresa: Pick<Empresa, 'modulosAtivos' | 'configuracoes'> | null | undefined,
  modulo: ModuloSistema,
  agoraMs = Date.now()
): TrialModuloResumo | null {
  return obterTrialsAtivosEmpresa(empresa, agoraMs).find((t) => t.moduloCodigo === modulo) || null;
}

/**
 * Resolve os módulos ativos de uma empresa (contratados + trials vigentes + dependências transitivas).
 * Mantém retrocompatibilidade: empresas legadas sem `modulosAtivos` definido recebem todos os módulos.
 */
export function resolverModulosAtivosEmpresa(
  empresa?: Pick<Empresa, 'modulosAtivos' | 'configuracoes'> & { plano?: PlanoEmpresa } | null,
  agoraMs = Date.now()
): ModuloSistema[] {
  if (!empresa) return ['core_pdv'];
  const baseModulos = Array.isArray(empresa.modulosAtivos)
    ? empresa.modulosAtivos
    : (empresa.plano && PLANOS_PRESETS[empresa.plano]?.modulos) || ['core_pdv'];
  const trials = obterTrialsAtivosEmpresa(empresa, agoraMs).map((t) => t.moduloCodigo);
  return normalizarModulosComDependencias([...baseModulos, ...trials]);
}

export function empresaPossuiModulo(
  empresa: Pick<Empresa, 'modulosAtivos' | 'configuracoes'> | null | undefined,
  modulo: ModuloSistema,
  agoraMs = Date.now()
): boolean {
  if (modulo === 'core_pdv') return true;
  return resolverModulosAtivosEmpresa(empresa, agoraMs).includes(modulo);
}

export function calcularValorSugeridoModulos(modulos: ModuloSistema[]): number {
  const normalizados = normalizarModulosComDependencias(modulos);
  const somaAddons = normalizados.reduce((acc, codigo) => {
    const item = obterModuloCatalogo(codigo);
    return acc + (item ? item.precoMensalSugerido : 0);
  }, 0);
  return VALOR_BASE_CORE + somaAddons;
}
