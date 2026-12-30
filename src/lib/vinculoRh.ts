import { Colaborador, Entregador, Role, Usuario, Veiculo } from '../types';

const CARGOS_ENTREGA_PALAVRAS = [
  'entregador',
  'motorista',
  'motoboy',
  'freteiro',
  'condutor',
  'piloto',
  'transporte',
];

function mesmaEmpresa(a?: string | null, b?: string | null): boolean {
  return (a || 'emp1') === (b || 'emp1');
}

function apenasDigitos(valor?: string): string {
  return (valor || '').replace(/\D/g, '');
}

export function dataHojeLocalIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ehCargoDeEntrega(cargo?: string): boolean {
  const c = (cargo || '').trim().toLowerCase();
  if (!c) return false;
  return CARGOS_ENTREGA_PALAVRAS.some((p) => c.includes(p));
}

export function colaboradorAtuaComoEntregador(
  colab?: Pick<Colaborador, 'cargo' | 'atuaComoEntregador'> | null
): boolean {
  if (!colab) return false;
  if (typeof colab.atuaComoEntregador === 'boolean') return colab.atuaComoEntregador;
  return ehCargoDeEntrega(colab.cargo);
}

export function isBicicletaVeiculo(tipo?: string, modelo?: string, placa?: string): boolean {
  const t = String(tipo || '').toUpperCase();
  const m = String(modelo || '').toLowerCase();
  const p = String(placa || '').toUpperCase();
  return (
    t === 'BICICLETA' ||
    m.includes('bicicleta') ||
    m.includes('bike') ||
    p.startsWith('BIKE')
  );
}

export function isMotoVeiculo(tipo?: string, modelo?: string): boolean {
  const t = String(tipo || '').toUpperCase();
  const m = String(modelo || '').toLowerCase();
  return (
    t === 'MOTO' ||
    t === 'TRICICLO' ||
    m.includes('moto') ||
    m.includes('fan') ||
    m.includes('titan') ||
    m.includes('cg') ||
    m.includes('fazer') ||
    m.includes('bros') ||
    m.includes('factor') ||
    m.includes('pcx') ||
    m.includes('nmax') ||
    m.includes('pop') ||
    m.includes('biz')
  );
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

/** Nome amigável sem o complemento entre parênteses, preservando acentos/maiúsculas. */
export function nomeSemComplementoParenteses(nome?: string): string {
  return (nome || '')
    .replace(/\([^)]*\)/g, ' ')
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

export type MotivoBloqueioRhCodigo =
  | 'SEM_ENTREGADOR'
  | 'SEM_RH'
  | 'RH_INATIVO'
  | 'DEMITIDO'
  | 'CARGO_INAPTO'
  | 'SEM_CNH'
  | 'CNH_VENCIDA'
  | 'CNH_CATEGORIA';

export interface AptidaoRhEntregadorResult {
  apto: boolean;
  colaborador?: Colaborador;
  codigo?: MotivoBloqueioRhCodigo;
  resumoCurto?: string;
  motivo?: string;
}

export function avaliarAptidaoRhEntregador(params: {
  ent?: Entregador | null;
  colaboradores: Colaborador[];
  usuarios?: Usuario[];
  roles?: Role[];
  veiculo?: Pick<Veiculo, 'tipo' | 'modelo' | 'placa'> | null;
  exigirCnh?: boolean;
}): AptidaoRhEntregadorResult {
  const { ent, colaboradores, usuarios = [], roles = [], veiculo, exigirCnh = Boolean(veiculo) } = params;
  if (!ent) {
    return {
      apto: false,
      codigo: 'SEM_ENTREGADOR',
      resumoCurto: 'Não selecionado',
      motivo: 'Selecione um entregador.',
    };
  }

  const colab = encontrarColaboradorDoEntregador(ent, colaboradores, usuarios);
  if (!colab) {
    return {
      apto: false,
      codigo: 'SEM_RH',
      resumoCurto: 'Sem RH',
      motivo: `O entregador "${ent.nome}" não possui colaborador de RH vinculado.`,
    };
  }

  if (colab.status !== 'ATIVO') {
    return {
      apto: false,
      colaborador: colab,
      codigo: 'RH_INATIVO',
      resumoCurto: `RH ${colab.status}`,
      motivo: `O colaborador "${colab.nome}" está com status "${colab.status}" no RH. Somente colaboradores ATIVOS podem operar.`,
    };
  }

  const hojeLocal = dataHojeLocalIso();
  if (colab.dataDemissao && colab.dataDemissao <= hojeLocal) {
    const [ano, mes, dia] = colab.dataDemissao.split('-');
    const dataFmt = dia && mes && ano ? `${dia}/${mes}/${ano}` : colab.dataDemissao;
    return {
      apto: false,
      colaborador: colab,
      codigo: 'DEMITIDO',
      resumoCurto: 'Desligado RH',
      motivo: `Colaborador "${colab.nome}" desligado/demitido em ${dataFmt}.`,
    };
  }

  const cargoNome = (colab.cargo || '').trim().toLowerCase();
  const roleColab = roles.find(
    (r) =>
      (r.name.trim().toLowerCase() === cargoNome || r.id === (colab as any).roleId) &&
      mesmaEmpresa(r.empresaId, ent.empresaId)
  );
  if (roleColab && roleColab.isActive === false) {
    return {
      apto: false,
      colaborador: colab,
      codigo: 'CARGO_INAPTO',
      resumoCurto: 'Cargo inativo',
      motivo: `O cargo "${roleColab.name}" associado ao colaborador está inativo no sistema.`,
    };
  }

  const atuaEntregaExplicitamente = colab.atuaComoEntregador === true;
  const atuaEntregaCargo = ehCargoDeEntrega(colab.cargo);
  const temPermissaoEntrega = Boolean(
    roleColab?.permissions?.despacharPedidos || roleColab?.permissions?.realizarAcertoCaixa
  );
  if (
    colab.atuaComoEntregador === false ||
    (!atuaEntregaExplicitamente && !atuaEntregaCargo && cargoNome && !temPermissaoEntrega)
  ) {
    return {
      apto: false,
      colaborador: colab,
      codigo: 'CARGO_INAPTO',
      resumoCurto: 'Cargo não entrega',
      motivo: `O colaborador "${colab.nome}" (${colab.cargo || 'Sem cargo'}) não está habilitado para atuar como entregador no RH.`,
    };
  }

  if (!exigirCnh) {
    return { apto: true, colaborador: colab };
  }

  if (veiculo && isBicicletaVeiculo(veiculo.tipo, veiculo.modelo, veiculo.placa)) {
    return { apto: true, colaborador: colab };
  }

  const cnhNum = (colab.cnh || ent.cnh || '').trim();
  if (!cnhNum) {
    return {
      apto: false,
      colaborador: colab,
      codigo: 'SEM_CNH',
      resumoCurto: 'Sem CNH',
      motivo: `Colaborador "${colab.nome}" não possui número de CNH cadastrado.`,
    };
  }

  const validade = (colab.validadeCnh || ent.validadeCnh || '').trim();
  if (!validade) {
    return {
      apto: false,
      colaborador: colab,
      codigo: 'CNH_VENCIDA',
      resumoCurto: 'CNH sem validade',
      motivo: `Colaborador "${colab.nome}" não possui data de validade da CNH informada.`,
    };
  }

  if (validade < hojeLocal) {
    const [ano, mes, dia] = validade.split('-');
    const validadeFmt = dia && mes && ano ? `${dia}/${mes}/${ano}` : validade;
    return {
      apto: false,
      colaborador: colab,
      codigo: 'CNH_VENCIDA',
      resumoCurto: 'CNH vencida',
      motivo: `A CNH do colaborador "${colab.nome}" está vencida desde ${validadeFmt}.`,
    };
  }

  if (veiculo) {
    const isMoto = isMotoVeiculo(veiculo.tipo, veiculo.modelo);
    const cat = (colab.categoriaCnh || ent.categoriaCnh || '').toUpperCase().trim();
    if (isMoto && !cat.includes('A')) {
      return {
        apto: false,
        colaborador: colab,
        codigo: 'CNH_CATEGORIA',
        resumoCurto: `CNH Cat. ${cat || 'N/A'}`,
        motivo: `A CNH do colaborador "${colab.nome}" (Cat. ${cat || 'N/A'}) não possui Categoria A exigida para moto.`,
      };
    }
    if (!isMoto && !['B', 'C', 'D', 'E'].some((c) => cat.includes(c))) {
      return {
        apto: false,
        colaborador: colab,
        codigo: 'CNH_CATEGORIA',
        resumoCurto: `CNH Cat. ${cat || 'N/A'}`,
        motivo: `A CNH do colaborador "${colab.nome}" (Cat. ${cat || 'N/A'}) não possui Categoria B/C/D/E exigida para este veículo.`,
      };
    }
  }

  return { apto: true, colaborador: colab };
}
