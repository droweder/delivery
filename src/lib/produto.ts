export function normalizarCodigoProduto(valor: unknown): string {
  return String(valor ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function rotuloComCodigo(codigo?: string | null, nome?: string | null): string {
  const cod = String(codigo || '').trim();
  const nomeLimpo = String(nome || '').trim();
  if (!cod) return nomeLimpo;
  if (!nomeLimpo) return cod;
  if (nomeLimpo.toUpperCase().startsWith(cod.toUpperCase())) return nomeLimpo;
  return `${cod} — ${nomeLimpo}`;
}

export function rotuloProduto(
  produto?: { codigo?: string | null; nome?: string | null } | null,
  nomeFallback = ''
): string {
  return rotuloComCodigo(produto?.codigo, produto?.nome || nomeFallback);
}

export function nomeItemComCodigo(
  item: {
    nomeProduto?: string | null;
    produtoNome?: string | null;
    codigoProduto?: string | null;
    produtoId?: string | null;
  },
  produtos?: Array<{ id: string; codigo?: string | null }> | null
): string {
  const doCatalogo = item.produtoId ? produtos?.find((produto) => produto.id === item.produtoId)?.codigo : undefined;
  return rotuloComCodigo(item.codigoProduto || doCatalogo, item.nomeProduto || item.produtoNome);
}
