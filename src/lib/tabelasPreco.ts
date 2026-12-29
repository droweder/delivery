import { Empresa, Produto, TabelaPrecoConfig } from '../types';

export const TABELAS_PRECO_PADRAO: TabelaPrecoConfig[] = [
  {
    id: 'DELIVERY',
    nome: 'Delivery',
    descricao: 'Preço padrão de venda usado no delivery e catálogo.',
    fixa: true,
  },
  {
    id: 'BALCAO',
    nome: 'Balcão',
    descricao: 'Preço de retirada no balcão. Vazio usa o preço Delivery.',
    fixa: true,
  },
  {
    id: 'ATACADO',
    nome: 'Atacado',
    descricao: 'Preço de atacado com quantidade mínima por pedido.',
    fixa: true,
  },
];

export function obterTabelasPrecoEmpresa(empresa?: Empresa | null): TabelaPrecoConfig[] {
  const custom = Array.isArray(empresa?.configuracoes?.tabelasPreco)
    ? empresa.configuracoes.tabelasPreco
    : [];
  if (custom.length === 0) return TABELAS_PRECO_PADRAO;

  const porId = new Map<string, TabelaPrecoConfig>();
  for (const padrao of TABELAS_PRECO_PADRAO) {
    porId.set(padrao.id, padrao);
  }
  for (const item of custom) {
    if (!item?.id || !item?.nome) continue;
    const existente = porId.get(item.id);
    porId.set(item.id, {
      id: item.id,
      nome: item.nome,
      descricao: item.descricao ?? existente?.descricao,
      fixa: existente?.fixa ?? item.fixa ?? false,
    });
  }
  return Array.from(porId.values());
}

export function obterPrecoProdutoTabela(produto: Produto, tabelaId: string): number | undefined {
  if (tabelaId === 'DELIVERY') return produto.precoRecarga;
  if (tabelaId === 'BALCAO') return produto.precoBalcao;
  if (tabelaId === 'ATACADO') return produto.precoAtacado;
  const val = produto.precosTabelas?.[tabelaId];
  return val != null && Number.isFinite(Number(val)) ? Number(val) : undefined;
}
