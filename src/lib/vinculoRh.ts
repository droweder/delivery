import { Colaborador, Entregador, Usuario } from '../types';

function mesmaEmpresa(a?: string | null, b?: string | null): boolean {
  return (a || 'emp1') === (b || 'emp1');
}

function apenasDigitos(valor?: string): string {
  return (valor || '').replace(/\D/g, '');
}

/** Nome usado na operação, sem o complemento do veículo entre parênteses. */
export function nomeOperacional(nome?: string): string {
  return (nome || '')
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nomesCompativeis(entregadorNome: string, colaboradorNome: string): boolean {
  if (!entregadorNome || !colaboradorNome) return false;
  if (entregadorNome === colaboradorNome) return true;
  const tokensEntregador = entregadorNome.split(' ').filter(Boolean);
  const tokensColaborador = colaboradorNome.split(' ').filter(Boolean);
  if (tokensEntregador.length < 2 || tokensColaborador.length < 2) return false;
  if (colaboradorNome.startsWith(`${entregadorNome} `) || entregadorNome.startsWith(`${colaboradorNome} `)) {
    return true;
  }
  return tokensEntregador[0] === tokensColaborador[0] && tokensEntregador[1] === tokensColaborador[1];
}

export function encontrarColaboradorDoEntregador(
  ent: Entregador,
  colaboradores: Colaborador[],
  usuarios: Usuario[] = []
): Colaborador | undefined {
  const daEmpresa = colaboradores.filter((c) => mesmaEmpresa(c.empresaId, ent.empresaId));

  const porId = daEmpresa.find((c) => ent.colaboradorId && c.id === ent.colaboradorId);
  if (porId) return porId;

  if (ent.usuarioIdVinculado) {
    const porUsuarioDireto = daEmpresa.find((c) => c.usuarioIdVinculado === ent.usuarioIdVinculado);
    if (porUsuarioDireto) return porUsuarioDireto;
  }

  const nomeEntregador = nomeOperacional(ent.nome);
  const usuarioDoEntregador = usuarios.find(
    (u) =>
      mesmaEmpresa(u.empresaId, ent.empresaId) &&
      (u.entregadorIdVinculado === ent.id ||
        (ent.usuarioIdVinculado && u.id === ent.usuarioIdVinculado) ||
        (nomeEntregador.length > 0 && nomeOperacional(u.nome) === nomeEntregador))
  );
  if (usuarioDoEntregador) {
    const porUsuario = daEmpresa.find((c) => c.usuarioIdVinculado === usuarioDoEntregador.id);
    if (porUsuario) return porUsuario;
  }

  const cpf = apenasDigitos(ent.cpf);
  if (cpf.length >= 11) {
    const porCpf = daEmpresa.find((c) => apenasDigitos(c.cpf) === cpf);
    if (porCpf) return porCpf;
  }

  const telefone = apenasDigitos(ent.telefone);
  if (telefone.length >= 10) {
    const porTelefone = daEmpresa.filter((c) => apenasDigitos(c.telefone) === telefone);
    if (porTelefone.length === 1) return porTelefone[0];
  }

  const porNome = daEmpresa.filter((c) => nomesCompativeis(nomeEntregador, nomeOperacional(c.nome)));
  if (porNome.length === 1) return porNome[0];
  return undefined;
}
