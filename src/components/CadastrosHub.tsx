import React, { useState, useRef, useEffect, useMemo } from 'react';
import { LocationPickerMap } from './LocationPickerMap';
import { MapaExtensaoBairros } from './MapaExtensaoBairros';
import { useModules } from '../contexts/TenantContext';
import { textoPedidoRecorrente, textoSaldoCasco, unificarSaldoCasco } from '../lib/operacaoRegras';
import { normalizarCodigoProduto, rotuloProduto } from '../lib/produto';
import {
  fatorUnidadeInsumo,
  quantidadePorUnidadeComRendimento,
  unidadesCompativeis,
} from '../lib/producao';
import {
  BairroTaxa,
  Cliente,
  Colaborador,
  Empresa,
  Entregador,
  ExtratoCashback,
  FormaPagamento,
  Pedido,
  PedidoRecorrente,
  Produto,
  TipoVasilhame,
  Usuario,
  Veiculo,
  ItemEstruturaProduto,
  Role,
} from '../types';
import { GestaoVeiculos } from './GestaoVeiculos';
import { GestaoColaboradores } from './GestaoColaboradores';
import { GestaoUsuarios } from './GestaoUsuarios';
import { GestaoCargos } from './GestaoCargos';
import { formatarDataHora, formatarMoeda } from '../lib/thermalPrinter';
import {
  FolderKanban,
  Package,
  Users,
  Truck,
  MapPin,
  Search,
  Plus,
  Edit,
  Trash2,
  Upload,
  Download,
  Star,
  StarOff,
  CheckCircle2,
  AlertTriangle,
  Phone,
  DollarSign,
  Clock,
  Battery,
  ShieldCheck,
  Tag,
  Check,
  X,
  FileSpreadsheet,
  Layers,
  Building2,
  Globe,
  Loader2,
  Sparkles,
  Car,
  History,
  UserCheck,
  ChefHat,
  Factory,
  Boxes,
  FileText,
  Briefcase,
  Image as ImageIcon,
} from 'lucide-react';
import { TabelasPrecoCadastro } from './TabelasPrecoCadastro';
import { ExcelFilterBadgeBar, ExcelTh } from './ExcelColumnFilter';
import { DataTableFooter, RowActionItem, RowActionMenu, TABLE_TD_CLASS, TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS, TableEmptyRow } from './DataTable';
import { useExcelGrid } from '../lib/excelGrid';
import { obterPrecoProdutoTabela, obterTabelasPrecoEmpresa } from '../lib/tabelasPreco';
import { ModalImportarProdutosErp } from './ModalImportarProdutosErp';
import { AbaModalProduto, ModalProduto } from './ModalProduto';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import { useFeedback } from './FeedbackSystem';
import {
  apenasDigitos,
  consultarCep,
  consultarCnpj,
  consultarDdd,
  consultarMunicipios,
  consultarUfs,
  formatarCep,
  formatarCpfCnpj,
  formatarTelefone,
  isCepValido, buscarEnderecosPorRua, ViaCepEndereco,
  isCnpj,
  isCpf,
  tipoDocumento,
  IbgeMunicipio,
  IbgeUf,
} from '../services/consultaApi';

interface Props {
  produtos: Produto[];
  clientes: Cliente[];
  entregadores: Entregador[];
  bairros: BairroTaxa[];
  pedidos?: Pedido[];
  veiculos?: Veiculo[];
  colaboradores?: Colaborador[];
  usuarios?: Usuario[];
  usuarioLogado?: Usuario | null;
  empresaAtual?: Empresa | null;
  onAtualizarEmpresa?: (dadosEmpresa: any) => Promise<any>;
  activeTab?: MainTab;
  setActiveTab?: (tab: MainTab) => void;
  isSuperAdmin?: boolean;
  pedidosPendentesCount?: number;
  pedidosEmRotaCount?: number;
  pedidosEntreguesCount?: number;
  onSalvarProduto: (produto: Partial<Produto> & { id?: string }) => Promise<Produto | void>;
  onExcluirProduto: (id: string) => Promise<void>;
  onSalvarCliente: (cliente: Partial<Cliente> & { id?: string }) => Promise<void>;
  onExcluirCliente: (id: string) => Promise<void>;
  onSalvarEntregador: (entregador: Partial<Entregador> & { id?: string }) => Promise<void>;
  onExcluirEntregador: (id: string) => Promise<void>;
  onSalvarBairro: (bairro: Partial<BairroTaxa> & { id?: string }) => Promise<void>;
  onExcluirBairro: (id: string) => Promise<void>;
  onImportarBairrosCidade?: (params?: {
    cidade?: string;
    estado?: string;
    taxaEntrega?: number;
    tempoMedioMin?: number;
  }) => Promise<{
    cidade: string;
    estado: string;
    encontrados: number;
    importados: number;
    ignorados: number;
  }>;
  onSalvarVeiculo?: (veiculo: Partial<Veiculo>) => Promise<void>;
  onExcluirVeiculo?: (id: string) => Promise<void>;
  onSalvarColaborador?: (colab: Partial<Colaborador>) => Promise<void>;
  onExcluirColaborador?: (id: string, excluirUsuario?: boolean) => Promise<void>;
  onSalvarUsuario?: (usuario: Partial<Usuario> & { id?: string }) => Promise<void>;
  onToggleAtivoUsuario?: (id: string) => Promise<void>;
  onExcluirUsuario?: (id: string) => Promise<void>;
  onImportarProdutosErp?: (produtosImportados: any[]) => Promise<void>;
  onClienteAtualizado?: () => Promise<void> | void;
  secao?: AbaCadastro;
  subSecao?: SubAbaEquipe;
}

type AbaCadastro = 'PRODUTOS' | 'TABELAS' | 'CLIENTES' | 'EQUIPE' | 'VEICULOS' | 'BAIRROS';
type SubAbaEquipe = 'ENTREGADORES' | 'COLABORADORES' | 'USUARIOS' | 'CARGOS';

function validarCpfDigitos(cpfRaw: string): boolean {
  const cpf = cpfRaw.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += Number(cpf[i]) * (10 - i);
  let d1 = (soma * 10) % 11;
  if (d1 === 10) d1 = 0;
  if (d1 !== Number(cpf[9])) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += Number(cpf[i]) * (11 - i);
  let d2 = (soma * 10) % 11;
  if (d2 === 10) d2 = 0;
  return d2 === Number(cpf[10]);
}

function validarCnpjDigitos(cnpjRaw: string): boolean {
  const cnpj = cnpjRaw.replace(/\D/g, '');
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (base: string, pesos: number[]) => {
    const soma = base.split('').reduce((acc, ch, i) => acc + Number(ch) * pesos[i], 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const d1 = calc(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(cnpj.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d1 === Number(cnpj[12]) && d2 === Number(cnpj[13]);
}

function validarCpfCnpjOpcional(doc?: string): string | null {
  const clean = (doc || '').replace(/\D/g, '');
  if (!clean) return null;
  if (clean.length === 11) {
    return validarCpfDigitos(clean) ? null : 'CPF inválido: dígito verificador não confere.';
  }
  if (clean.length === 14) {
    return validarCnpjDigitos(clean) ? null : 'CNPJ inválido: dígito verificador não confere.';
  }
  return 'Documento deve ter 11 dígitos (CPF) ou 14 dígitos (CNPJ), ou ficar em branco.';
}

const UNIDADES_RECEITA = ['KG', 'G', 'L', 'ML', 'CENTO', 'UN', 'PACOTE', 'CX', 'GL'];

function calcularCustoLinhaInsumo(
  insumo: Produto | undefined,
  qtd: number,
  unidadeReceita: string
): number {
  if (!insumo) return 0;
  const custoBase = Number(insumo.precoCusto ?? insumo.precoRecarga ?? 0);
  const fator = fatorUnidadeInsumo(unidadeReceita, insumo.unidadeMedida);
  return Number((custoBase * qtd * fator).toFixed(4));
}

export const CadastrosHub: React.FC<Props> = ({
  produtos,
  clientes,
  entregadores,
  bairros,
  pedidos = [],
  veiculos = [],
  colaboradores = [],
  usuarios = [],
  usuarioLogado,
  empresaAtual,
  onAtualizarEmpresa,
  activeTab = 'cad_produtos',
  setActiveTab = (_tab: MainTab) => {},
  isSuperAdmin = false,
  pedidosPendentesCount = 0,
  pedidosEmRotaCount = 0,
  pedidosEntreguesCount = 0,
  onSalvarProduto,
  onExcluirProduto,
  onSalvarCliente,
  onExcluirCliente,
  onSalvarEntregador,
  onExcluirEntregador,
  onSalvarBairro,
  onExcluirBairro,
  onImportarBairrosCidade,
  onSalvarVeiculo = async () => {},
  onExcluirVeiculo = async () => {},
  onSalvarColaborador = async () => {},
  onExcluirColaborador = async () => {},
  onSalvarUsuario = async () => {},
  onToggleAtivoUsuario = async () => {},
  onExcluirUsuario = async () => {},
  onImportarProdutosErp,
  onClienteAtualizado,
  secao = 'PRODUTOS',
  subSecao,
}) => {
  const { hasModule, empresa } = useModules();
  const empresaRef = empresaAtual || empresa;
  const tabelasPreco = useMemo(() => obterTabelasPrecoEmpresa(empresaRef), [empresaRef]);
  const temVasilhames = hasModule('vasilhames');
  const temProducao = hasModule('producao');
  const temImportadorErp = hasModule('importador_erp');
  const temDelivery = hasModule('delivery_rotas');
  const temFrota = hasModule('frota_jornadas');
  const cidadePadraoEmpresa = empresa?.cidade || 'São Paulo';
  const ufPadraoEmpresa = empresa?.estado || 'SP';

  const { toast, confirmDialog } = useFeedback();
  const [abaAtiva, setAbaAtiva] = useState<AbaCadastro>(secao);
  const [subAbaEquipe, setSubAbaEquipe] = useState<SubAbaEquipe>(subSecao || 'COLABORADORES');
  const [busca, setBusca] = useState('');
  const [modalErpAberto, setModalErpAberto] = useState(false);
  const [abaProdutoModal, setAbaProdutoModal] = useState<AbaModalProduto>('dados');
  const [modalLoteImagensAberto, setModalLoteImagensAberto] = useState(false);
  const [carregandoLoteImagens, setCarregandoLoteImagens] = useState(false);
  const [salvandoLoteImagens, setSalvandoLoteImagens] = useState(false);
  const [loteImagens, setLoteImagens] = useState<
    Array<{
      produto: Produto;
      candidatas: Array<{ url: string; thumbUrl: string; title: string; source: string }>;
      selecionadaUrl: string | null;
    }>
  >([]);
  const [rolesProducao, setRolesProducao] = useState<Role[]>([]);

  useEffect(() => {
    if (!temProducao) return;
    fetch('/api/roles')
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setRolesProducao(Array.isArray(data) ? data.filter((r: Role) => r.isActive) : []))
      .catch(() => {});
  }, [temProducao]);
  const [abaCliente, setAbaCliente] = useState<'cadastro' | 'endereco' | 'recorrencia'>('cadastro');

  // Extrato Cashback do Cliente
  const [clienteExtratoModal, setClienteExtratoModal] = useState<Cliente | null>(null);
  const [extratoCashback, setExtratoCashback] = useState<ExtratoCashback[]>([]);
  const [carregandoExtratoCliente, setCarregandoExtratoCliente] = useState(false);

  // Modals state
  const [produtoModal, setProdutoModal] = useState<Partial<Produto> | null>(null);
  const [clienteModal, setClienteModal] = useState<Partial<Cliente> | null>(null);
  const clienteModalAberto = Boolean(clienteModal);
  const [entregadorModal, setEntregadorModal] = useState<Partial<Entregador> | null>(null);
  const [bairroModal, setBairroModal] = useState<Partial<BairroTaxa> | null>(null);
  const [importandoBairrosCidade, setImportandoBairrosCidade] = useState(false);
  const [modalImportarBairrosAberto, setModalImportarBairrosAberto] = useState(false);
  const [ufsImportacao, setUfsImportacao] = useState<IbgeUf[]>([]);
  const [municipiosImportacao, setMunicipiosImportacao] = useState<IbgeMunicipio[]>([]);
  const [carregandoUfsImportacao, setCarregandoUfsImportacao] = useState(false);
  const [carregandoMunicipiosImportacao, setCarregandoMunicipiosImportacao] = useState(false);
  const [ufImportacao, setUfImportacao] = useState(ufPadraoEmpresa);
  const [cidadeImportacao, setCidadeImportacao] = useState(cidadePadraoEmpresa);
  const [taxaImportacao, setTaxaImportacao] = useState(5);
  const [tempoImportacao, setTempoImportacao] = useState(25);

  // Filtro por Tipo de Produto
  const [filtroTipoProduto, setFiltroTipoProduto] = useState<string>('TODOS');

  const [salvando, setSalvando] = useState(false);
  const [consultandoCnpj, setConsultandoCnpj] = useState(false);
  const [consultandoCep, setConsultandoCep] = useState(false);
  const [consultandoCepBairro, setConsultandoCepBairro] = useState(false);
  const [cepBairroBusca, setCepBairroBusca] = useState('');
  const [statusCnpjInfo, setStatusCnpjInfo] = useState<string | null>(null);
  const [erroCnpjInfo, setErroCnpjInfo] = useState<string | null>(null);
  const [sugestoesEndereco, setSugestoesEndereco] = useState<ViaCepEndereco[]>([]);
  const [buscandoSugestoes, setBuscandoSugestoes] = useState(false);
  const [mostrarSugestoes, setMostrarSugestoes] = useState(false);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleRuaChange = (rua: string) => {
    setClienteModal({ ...clienteModal, endereco: rua.toUpperCase() });
    if (rua.length < 3) {
      setSugestoesEndereco([]);
      setMostrarSugestoes(false);
      return;
    }
    
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    
    timeoutRef.current = setTimeout(async () => {
      setBuscandoSugestoes(true);
      const estadoStr = clienteModal?.estado || ufPadraoEmpresa;
      const cidadeStr = clienteModal?.cidade || cidadePadraoEmpresa;
      const res = await buscarEnderecosPorRua(estadoStr, cidadeStr, rua);
      setSugestoesEndereco(res);
      setMostrarSugestoes(res.length > 0);
      setBuscandoSugestoes(false);
    }, 500);
  };

  const selecionarSugestaoEndereco = (end: ViaCepEndereco) => {
    const cepFormatado = formatarCep(end.cep);
    const bairroMatch = bairros.find(b => end.bairro && (b.nome.toLowerCase().includes(end.bairro.toLowerCase()) || end.bairro.toLowerCase().includes(b.nome.toLowerCase())));
    
    setClienteModal({
      ...clienteModal,
      endereco: end.logradouro.toUpperCase(),
      cep: cepFormatado,
      bairroId: bairroMatch ? bairroMatch.id : clienteModal?.bairroId,
      bairroNome: bairroMatch ? bairroMatch.nome : (clienteModal?.bairroNome || end.bairro)
    });
    setMostrarSugestoes(false);
  };
  const [infoDdd, setInfoDdd] = useState<string | null>(null);

  const exibirNotificacao = (tipo: 'sucesso' | 'erro' | 'aviso', texto: string) => {
    toast({ tipo, mensagem: texto });
  };

  // --------------------------------------------------------------------------
  // CONSULTAS EXTERNAS DE CNPJ, CEP E DDD (BRASILAPI)
  // --------------------------------------------------------------------------
  const handleConsultarDddCliente = async (ddd: string) => {
    if (ddd.length !== 2) return;
    try {
      const res = await consultarDdd(ddd);
      if (res && res.state) {
        setInfoDdd(`DDD ${ddd}: ${res.state}`);
        setClienteModal((prev) => {
          if (!prev) return prev;
          const novoEstado = prev.estado || res.state;
          const novaCidade = prev.cidade || (res.cities && res.cities.length === 1 ? res.cities[0] : prev.cidade);
          return {
            ...prev,
            estado: novoEstado,
            cidade: novaCidade,
          };
        });
      }
    } catch {
      // Ignora erro de DDD incompleto
    }
  };
  const handleConsultarCnpjCliente = async (docCnpjParam?: string) => {
    const raw = docCnpjParam || clienteModal?.cpfCnpj || '';
    const clean = apenasDigitos(raw);

    if (clean.length !== 14) {
      return;
    }

    try {
      setConsultandoCnpj(true);
      setStatusCnpjInfo(null);
      setErroCnpjInfo(null);
      const res = await consultarCnpj(clean);

      // Tenta achar bairro correspondente
      let bairroCorrespondente = bairros.find(
        (b) => res.bairro && (b.nome.toLowerCase().includes(res.bairro.toLowerCase()) || res.bairro.toLowerCase().includes(b.nome.toLowerCase()))
      );

      setClienteModal((prev) => ({
        ...prev,
        nome: res.nomeFantasia || res.razaoSocial || prev?.nome || '',
        telefone: res.telefone ? formatarTelefone(res.telefone) : prev?.telefone || '',
        email: res.email || prev?.email || '',
        cpfCnpj: res.cnpjFormatado,
        cep: res.cepFormatado || prev?.cep || '',
        endereco: res.logradouro || prev?.endereco || '',
        numero: res.numero || prev?.numero || '',
        complemento: res.complemento || prev?.complemento || '',
        cidade: res.cidade || prev?.cidade || '',
        estado: res.estado || prev?.estado || '',
        bairroId: bairroCorrespondente ? bairroCorrespondente.id : prev?.bairroId || bairros[0]?.id,
        bairroNome: bairroCorrespondente ? bairroCorrespondente.nome : res.bairro || prev?.bairroNome || '',
      }));

      setStatusCnpjInfo(`${res.situacao || 'ATIVO'} • ${res.cidade}/${res.estado}`);
      setErroCnpjInfo(null);
      exibirNotificacao('sucesso', `CNPJ de ${res.nomeFantasia || res.razaoSocial} localizado e preenchido automaticamente!`);

      // Foco automático no número ou complemento após carregar dados
      setTimeout(() => {
        const el = document.getElementById('input-cliente-numero');
        if (el) el.focus();
      }, 100);
    } catch (e: any) {
      const msg = e.message || 'CNPJ não localizado na Receita Federal.';
      setErroCnpjInfo(msg);
      setStatusCnpjInfo(null);
      exibirNotificacao('erro', `Aviso: ${msg}`);
    } finally {
      setConsultandoCnpj(false);
    }
  };

  const handleConsultarCepCliente = async (cepParam?: string) => {
    const raw = cepParam || clienteModal?.cep || '';
    const clean = apenasDigitos(raw);

    if (clean.length !== 8) {
      if (!cepParam) {
        exibirNotificacao('erro', 'CEP deve conter 8 dígitos numéricos.');
      }
      return;
    }

    try {
      setConsultandoCep(true);
      const res = await consultarCep(clean);

      if (res.localizado === false) {
        setClienteModal((prev) => ({
          ...prev,
          cep: res.cepFormatado,
        }));
        exibirNotificacao('aviso', res.mensagem || `CEP ${res.cepFormatado} não localizado nos Correios. Preencha o endereço manualmente.`);
        return;
      }

      let bairroCorrespondente = bairros.find(
        (b) => res.bairro && (b.nome.toLowerCase().includes(res.bairro.toLowerCase()) || res.bairro.toLowerCase().includes(b.nome.toLowerCase()))
      );

      setClienteModal((prev) => ({
        ...prev,
        cep: res.cepFormatado,
        endereco: res.logradouro || prev?.endereco || '',
        complemento: res.complemento || prev?.complemento || '',
        cidade: res.cidade || prev?.cidade || '',
        estado: res.estado || prev?.estado || '',
        bairroId: bairroCorrespondente ? bairroCorrespondente.id : prev?.bairroId || bairros[0]?.id,
        bairroNome: bairroCorrespondente ? bairroCorrespondente.nome : res.bairro || prev?.bairroNome || '',
        lat: res.lat || prev?.lat || -23.55052,
        lng: res.lng || prev?.lng || -46.633308,
      }));

      exibirNotificacao('sucesso', `Endereço preenchido via CEP: ${res.logradouro || 'Rua'}, ${res.bairro || ''} - ${res.cidade}/${res.estado}`);

      // Foco no número
      setTimeout(() => {
        const el = document.getElementById('input-cliente-numero');
        if (el) el.focus();
      }, 100);
    } catch (e: any) {
      exibirNotificacao('aviso', e.message || 'Não foi possível consultar este CEP. Preencha o endereço manualmente.');
    } finally {
      setConsultandoCep(false);
    }
  };

  const handleConsultarCepBairro = async () => {
    if (!cepBairroBusca) return;
    const clean = cepBairroBusca.replace(/\D/g, '');
    if (clean.length !== 8) {
      exibirNotificacao('erro', 'Informe um CEP válido com 8 dígitos.');
      return;
    }

    try {
      setConsultandoCepBairro(true);
      const res = await consultarCep(clean);
      if (res.bairro) {
        setBairroModal((prev) => ({
          ...prev,
          nome: res.bairro,
        }));
        exibirNotificacao('sucesso', `Bairro "${res.bairro}" identificado para ${res.cidade}/${res.estado}!`);
      } else {
        exibirNotificacao('erro', `Não foi possível identificar o nome do bairro pelo CEP ${res.cepFormatado}.`);
      }
    } catch (e: any) {
      exibirNotificacao('erro', e.message || 'Erro ao consultar CEP do bairro.');
    } finally {
      setConsultandoCepBairro(false);
    }
  };

  // --------------------------------------------------------------------------
  // HANDLERS PRODUTOS
  // --------------------------------------------------------------------------
  const handleToggleMaisUtilizado = async (prod: Produto) => {
    try {
      await onSalvarProduto({ ...prod, maisUtilizado: !prod.maisUtilizado });
      exibirNotificacao(
        'sucesso',
        `Produto ${prod.nome} ${!prod.maisUtilizado ? 'marcado como Mais Utilizado ⭐' : 'desmarcado'}`
      );
    } catch (e: any) {
      exibirNotificacao('erro', e.message);
    }
  };

  const abrirExtratoCliente = async (cli: Cliente) => {
    setClienteExtratoModal(cli);
    setCarregandoExtratoCliente(true);
    setExtratoCashback([]);
    try {
      const resCash = await fetch(`/api/clientes/${cli.id}/cashback-extrato`);
      if (resCash.ok) {
        const dCash = await resCash.json().catch(() => []);
        setExtratoCashback(Array.isArray(dCash) ? dCash : []);
      }
    } catch {
      // ignora silenciosamente mantendo vazio
    } finally {
      setCarregandoExtratoCliente(false);
    }
  };

  const abrirLoteImagensCatalogo = async () => {
    const semFoto = produtos
      .filter((p) => p.tipoItem !== 'INSUMO_MATERIA_PRIMA' && p.exibirNoCatalogo !== false && !p.imagemUrl)
      .slice(0, 15);
    if (semFoto.length === 0) {
      toast.sucesso('Todos os produtos do catálogo já possuem imagem!');
      return;
    }
    setModalLoteImagensAberto(true);
    setCarregandoLoteImagens(true);
    setLoteImagens(semFoto.map((p) => ({ produto: p, candidatas: [], selecionadaUrl: null })));

    const resultados: Array<{ produto: Produto; candidatas: any[]; selecionadaUrl: string | null }> = [];
    for (let i = 0; i < semFoto.length; i += 3) {
      const fatia = semFoto.slice(i, i + 3);
      const bloco = await Promise.all(
        fatia.map(async (p) => {
          try {
            const res = await fetch('/api/produtos/buscar-imagens', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                nome: p.nome,
                marca: p.marca,
                categoria: p.categoria,
                descricao: p.descricao,
              }),
            });
            const data = await res.json().catch(() => ({}));
            const cands = Array.isArray(data.imagens) ? data.imagens.slice(0, 5) : [];
            return {
              produto: p,
              candidatas: cands,
              selecionadaUrl: cands[0]?.url || null,
            };
          } catch {
            return { produto: p, candidatas: [], selecionadaUrl: null };
          }
        })
      );
      resultados.push(...bloco);
    }
    setLoteImagens(resultados);
    setCarregandoLoteImagens(false);
  };

  const aplicarLoteImagens = async () => {
    const escolhidos = loteImagens.filter((item) => item.selecionadaUrl);
    if (escolhidos.length === 0) {
      toast.aviso('Selecione ao menos uma imagem para aplicar.');
      return;
    }
    setSalvandoLoteImagens(true);
    let salvos = 0;
    try {
      for (const item of escolhidos) {
        const impRes = await fetch('/api/produtos/importar-imagem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: item.selecionadaUrl, produtoId: item.produto.id }),
        });
        const impData = await impRes.json().catch(() => ({}));
        const urlFinal = impRes.ok && impData.imagemUrl ? impData.imagemUrl : item.selecionadaUrl!;
        await onSalvarProduto({ ...item.produto, imagemUrl: urlFinal });
        salvos += 1;
      }
      setModalLoteImagensAberto(false);
      toast.sucesso(`${salvos} produto(s) atualizados com foto no catálogo!`);
    } catch (err: any) {
      toast.erro(err?.message || 'Erro ao aplicar fotos em lote.');
    } finally {
      setSalvandoLoteImagens(false);
    }
  };

  // --------------------------------------------------------------------------
  // HANDLERS CLIENTES
  // --------------------------------------------------------------------------
  const handleSalvarCliente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteModal?.nome || !clienteModal?.telefone) {
      setAbaCliente('cadastro');
      toast.aviso('Informe nome e telefone na guia Cadastro.');
      return;
    }
    const erroDoc = validarCpfCnpjOpcional(clienteModal.cpfCnpj);
    if (erroDoc) {
      exibirNotificacao('erro', erroDoc);
      return;
    }
    try {
      setSalvando(true);
      await onSalvarCliente({
        ...clienteModal,
        cidade: clienteModal.cidade || cidadePadraoEmpresa,
        estado: clienteModal.estado || ufPadraoEmpresa,
      });
      setClienteModal(null);
      exibirNotificacao('sucesso', 'Cliente salvo com sucesso!');
    } catch (e: any) {
      exibirNotificacao('erro', e.message || 'Erro ao salvar cliente');
    } finally {
      setSalvando(false);
    }
  };

  // --------------------------------------------------------------------------
  // HANDLERS ENTREGADORES
  // --------------------------------------------------------------------------
  const handleSalvarEntregador = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entregadorModal?.nome) return;
    const cpfDigits = apenasDigitos(entregadorModal.cpf || '');
    if (cpfDigits && (cpfDigits.length !== 11 || !validarCpfDigitos(cpfDigits))) {
      exibirNotificacao('erro', 'CPF do entregador inválido.');
      return;
    }
    try {
      setSalvando(true);
      await onSalvarEntregador(entregadorModal);
      setEntregadorModal(null);
      exibirNotificacao('sucesso', 'Colaborador salvo com sucesso!');
    } catch (e: any) {
      exibirNotificacao('erro', e.message || 'Erro ao salvar colaborador');
    } finally {
      setSalvando(false);
    }
  };

  // --------------------------------------------------------------------------
  // HANDLERS BAIRROS
  // --------------------------------------------------------------------------
  const handleSalvarBairro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bairroModal?.nome) return;
    try {
      setSalvando(true);
      await onSalvarBairro(bairroModal);
      setBairroModal(null);
      exibirNotificacao('sucesso', 'Bairro/Taxa salvo com sucesso!');
    } catch (e: any) {
      exibirNotificacao('erro', e.message || 'Erro ao salvar bairro');
    } finally {
      setSalvando(false);
    }
  };

  const abrirModalImportarBairros = async () => {
    if (!onImportarBairrosCidade) return;
    const taxaPadrao = Number(empresaRef?.configuracoes?.cobrarTaxaEntregaPadrao ?? 5);
    setUfImportacao(ufPadraoEmpresa);
    setCidadeImportacao(cidadePadraoEmpresa);
    setTaxaImportacao(Number.isFinite(taxaPadrao) ? taxaPadrao : 5);
    setTempoImportacao(25);
    setModalImportarBairrosAberto(true);
    setCarregandoUfsImportacao(true);
    try {
      const ufs = await consultarUfs();
      setUfsImportacao(ufs);
    } catch {
      setUfsImportacao([]);
    } finally {
      setCarregandoUfsImportacao(false);
    }
  };

  useEffect(() => {
    if (!modalImportarBairrosAberto || !ufImportacao || ufImportacao.length !== 2) {
      setMunicipiosImportacao([]);
      return;
    }
    let ativo = true;
    setCarregandoMunicipiosImportacao(true);
    consultarMunicipios(ufImportacao)
      .then((lista) => {
        if (!ativo) return;
        setMunicipiosImportacao(lista);
        const existe = lista.some(
          (m) => m.nome.localeCompare(cidadeImportacao, 'pt-BR', { sensitivity: 'accent' }) === 0
        );
        if (!existe && lista.length > 0) {
          const padrao = lista.find(
            (m) => m.nome.localeCompare(cidadePadraoEmpresa, 'pt-BR', { sensitivity: 'accent' }) === 0
          );
          setCidadeImportacao(padrao?.nome || lista[0].nome);
        }
      })
      .catch(() => {
        if (ativo) setMunicipiosImportacao([]);
      })
      .finally(() => {
        if (ativo) setCarregandoMunicipiosImportacao(false);
      });
    return () => {
      ativo = false;
    };
  }, [modalImportarBairrosAberto, ufImportacao]);

  const handleConfirmarImportarBairros = async () => {
    if (!onImportarBairrosCidade) return;
    const cidade = cidadeImportacao.trim();
    const estado = ufImportacao.trim().toUpperCase();
    if (!cidade || estado.length !== 2) {
      exibirNotificacao('erro', 'Selecione a UF e a cidade para importar os bairros.');
      return;
    }
    try {
      setImportandoBairrosCidade(true);
      const resultado = await onImportarBairrosCidade({
        cidade,
        estado,
        taxaEntrega: Number.isFinite(taxaImportacao) ? taxaImportacao : 5,
        tempoMedioMin: Number.isFinite(tempoImportacao) && tempoImportacao > 0 ? tempoImportacao : 25,
      });
      setModalImportarBairrosAberto(false);
      if (resultado.importados === 0) {
        exibirNotificacao(
          'aviso',
          `Nenhum bairro novo em ${resultado.cidade}/${resultado.estado}. ${resultado.ignorados} já estavam cadastrados.`
        );
      } else {
        exibirNotificacao(
          'sucesso',
          `${resultado.importados} bairros importados de ${resultado.cidade}/${resultado.estado}` +
            (resultado.ignorados > 0 ? ` (${resultado.ignorados} já existiam).` : '.')
        );
      }
    } catch (e: any) {
      exibirNotificacao('erro', e.message || 'Erro ao importar bairros da cidade');
    } finally {
      setImportandoBairrosCidade(false);
    }
  };

  // --------------------------------------------------------------------------
  // FILTERED DATA
  // --------------------------------------------------------------------------
  const produtosFiltrados = useMemo(() => {
    const termo = busca.toLowerCase();
    return produtos.filter((p) => {
      if (!termo) return true;
      return (
        p.nome.toLowerCase().includes(termo) ||
        (p.marca || '').toLowerCase().includes(termo) ||
        (p.categoria || '').toLowerCase().includes(termo) ||
        (p.codigo || '').toLowerCase().includes(termo)
      );
    });
  }, [produtos, busca]);

  const clientesFiltrados = useMemo(() => {
    const termo = busca.toLowerCase();
    if (!termo) return clientes;
    return clientes.filter(
      (c) =>
        c.nome.toLowerCase().includes(termo) ||
        c.telefone.includes(busca) ||
        c.endereco.toLowerCase().includes(termo) ||
        c.bairroNome.toLowerCase().includes(termo)
    );
  }, [clientes, busca]);

  const entregadoresFiltrados = useMemo(() => {
    const termo = busca.toLowerCase();
    if (!termo) return entregadores;
    return entregadores.filter(
      (e) =>
        e.nome.toLowerCase().includes(termo) ||
        e.veiculo.toLowerCase().includes(termo) ||
        e.placa.toLowerCase().includes(termo)
    );
  }, [entregadores, busca]);

  const bairrosFiltrados = useMemo(() => {
    const termo = busca.toLowerCase();
    if (!termo) return bairros;
    return bairros.filter((b) => (b.nome || '').toLowerCase().includes(termo));
  }, [bairros, busca]);

  useEffect(() => {
    setAbaAtiva(secao);
    setBusca('');
  }, [secao]);

  useEffect(() => {
    if (subSecao) setSubAbaEquipe(subSecao);
  }, [subSecao]);

  const ultimoPedidoCliente = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const pedido of pedidos) {
      if (!pedido.clienteId || !pedido.criadoEm) continue;
      const atual = mapa.get(pedido.clienteId);
      if (!atual || pedido.criadoEm > atual) mapa.set(pedido.clienteId, pedido.criadoEm);
    }
    return mapa;
  }, [pedidos]);

  const excelProdutosGetters = useMemo(() => {
    const base: Record<string, (p: Produto) => string | number | boolean | null | undefined> = {
      favorito: (p) => (p.maisUtilizado ? 'Sim' : 'Não'),
      codigo: (p) => p.codigo,
      nome: (p) => p.nome,
      categoria: (p) => p.categoria || 'OUTROS',
      casco: (p) => (p.tipoVasilhame && p.tipoVasilhame !== 'NENHUM' ? p.tipoVasilhame : 'Nenhum'),
      custo: (p) => (p.precoCusto ? Number(p.precoCusto) : null),
      completo: (p) => (p.permiteVendaCasco ? Number(p.precoCompleto) : null),
    };
    for (const tab of tabelasPreco) {
      base[`tabela_${tab.id}`] = (p) => {
        const val = obterPrecoProdutoTabela(p, tab.id);
        return val != null ? Number(val) : null;
      };
    }
    return base;
  }, [tabelasPreco]);

  const excelProdutosTypes = useMemo(() => {
    const types: Record<string, 'text' | 'number' | 'currency' | 'date' | 'boolean'> = {
      custo: 'currency',
      completo: 'currency',
    };
    for (const tab of tabelasPreco) {
      types[`tabela_${tab.id}`] = 'currency';
    }
    return types;
  }, [tabelasPreco]);

  const excelProdutos = useExcelGrid(produtosFiltrados, excelProdutosGetters, {
    columnTypes: excelProdutosTypes,
    defaultPageSize: 25,
  });

  const excelClientes = useExcelGrid(
    clientesFiltrados,
    {
      nome: (c) => c.nome,
      telefone: (c) => c.telefone,
      endereco: (c) => `${c.endereco || ''}${c.numero ? `, ${c.numero}` : ''}`.trim(),
      bairro: (c) => c.bairroNome || '',
      cascos: (c) => textoSaldoCasco(unificarSaldoCasco(c.vasilhamesComCliente, c.vasilhamesPendentes)),
      pedidos: (c) => c.totalPedidos || 0,
    },
    { columnTypes: { pedidos: 'number' }, defaultPageSize: 25 }
  );

  const excelBairros = useExcelGrid(
    bairrosFiltrados,
    {
      nome: (b) => b.nome,
      tempoMedio: (b) => b.tempoMedioMin,
      status: (b) => (b.ativo !== false ? 'Ativo' : 'Inativo'),
      taxa: (b) => Number(b.taxaEntrega) || 0,
    },
    { columnTypes: { tempoMedio: 'number', taxa: 'currency' }, defaultPageSize: 25 }
  );

  useEffect(() => {
    if (!temProducao && filtroTipoProduto !== 'TODOS') {
      setFiltroTipoProduto('TODOS');
    }
  }, [temProducao, filtroTipoProduto]);

  useEffect(() => {
    if (clienteModalAberto) setAbaCliente('cadastro');
  }, [clienteModalAberto, clienteModal?.id]);

  const podeEditarRegras = usuarioLogado?.perfil === 'ADMIN' || usuarioLogado?.perfil === 'SUPER_ADMIN' || isSuperAdmin;
  const podeGerenciarUsuarios = Boolean(
    podeEditarRegras || usuarioLogado?.permissoes?.gerenciarUsuarios
  );

  const subTabsEquipe = useMemo<TabItem<SubAbaEquipe>[]>(() => {
    const subs: TabItem<SubAbaEquipe>[] = [];
    if (temDelivery) {
      subs.push({ id: 'ENTREGADORES', label: 'Entregadores', badge: entregadores.length, icon: Truck });
    }
    if (temFrota) {
      subs.push({ id: 'COLABORADORES', label: 'Colaboradores (RH)', badge: colaboradores.length, icon: UserCheck });
    }
    if (podeGerenciarUsuarios) {
      subs.push({ id: 'USUARIOS', label: 'Usuários & Permissões', badge: usuarios.length, icon: ShieldCheck });
      subs.push({ id: 'CARGOS', label: 'Cargos & Ocupação', icon: Briefcase });
    }
    return subs;
  }, [temDelivery, temFrota, podeGerenciarUsuarios, entregadores.length, colaboradores.length, usuarios.length]);

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Ações e Pesquisa Contextuais Montadas Diretamente na Barra Superior */}
      <TopBarActions>
        {/* Barra de Busca Compacta na TopBar */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={
              abaAtiva === 'PRODUTOS'
                ? 'Buscar produto, marca, ref...'
                : abaAtiva === 'CLIENTES'
                ? 'Buscar cliente, tel, endereço...'
                : abaAtiva === 'TABELAS'
                ? 'Buscar produto na tabela...'
                : abaAtiva === 'EQUIPE'
                ? subAbaEquipe === 'CARGOS'
                  ? 'Buscar cargo, setor ou colaborador...'
                  : 'Buscar na equipe, login, placa...'
                : abaAtiva === 'VEICULOS'
                ? 'Buscar veículo por placa, modelo...'
                : 'Buscar bairro atendido...'
            }
            className="w-36 sm:w-56 pl-8 pr-7 py-1.5 text-xs rounded-xl bg-slate-800 border border-slate-700 focus:border-blue-500 text-white placeholder-slate-400 focus:outline-none transition-all shadow-inner"
          />
          {busca && (
            <button
              onClick={() => setBusca('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
            >
              ×
            </button>
          )}
        </div>

        {/* Botões de Ação na Barra Superior */}
        {abaAtiva === 'PRODUTOS' && temImportadorErp && (
          <button
            type="button"
            onClick={() => setModalErpAberto(true)}
            className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Importar ERP</span>
          </button>
        )}

        {abaAtiva === 'PRODUTOS' && (
          <button
            type="button"
            onClick={abrirLoteImagensCatalogo}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
            title="Buscar fotos na internet para produtos sem imagem"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fotos Catálogo</span>
          </button>
        )}

        {abaAtiva === 'PRODUTOS' && (
              <button
                onClick={() => {
                  setAbaProdutoModal('dados');
                  setProdutoModal({
                    nome: '',
                    codigo: '',
                    marca: '',
                    codigoBarras: '',
                    tipoItem: temProducao ? 'PRODUTO_FINAL' : 'REVENDA',
                    categoria: temVasilhames ? 'GAS' : 'OUTROS',
                    tipoVasilhame: 'NENHUM',
                    unidadeMedida: 'UN',
                    precoRecarga: 0,
                    precoCompleto: 0,
                    precoCusto: 0,
                    estoqueCheio: 10,
                    estoqueVazio: 0,
                    estoqueMinimo: 5,
                    permiteVendaCasco: false,
                    maisUtilizado: false,
                    geraOpAutomatica: false,
                    ehCombo: false,
                    itensCombo: [],
                  });
                }}
                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Novo Produto</span>
              </button>
        )}

        {abaAtiva === 'CLIENTES' && (
          <button
            onClick={() =>
              setClienteModal({
                nome: '',
                telefone: '',
                endereco: '',
                numero: '',
                complemento: '',
                referencia: '',
                cidade: cidadePadraoEmpresa,
                estado: ufPadraoEmpresa,
                bairroId: bairros[0]?.id || 'b1',
                saldoDevedor: 0,
                vasilhamesPendentes: { P13: 0, P20L: 0 },
                pedidoRecorrente: null,
              })
            }
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Cliente</span>
          </button>
        )}

        {abaAtiva === 'EQUIPE' && subAbaEquipe === 'ENTREGADORES' && (
          <button
            onClick={() =>
              setEntregadorModal({
                nome: '',
                telefone: '',
                veiculo: 'Moto (Padrão)',
                placa: '',
                status: 'DISPONIVEL',
                bateriaNivel: 100,
              })
            }
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Entregador</span>
          </button>
        )}

        {abaAtiva === 'BAIRROS' && (
          <>
            {onImportarBairrosCidade && (
              <button
                type="button"
                onClick={abrirModalImportarBairros}
                disabled={importandoBairrosCidade}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
                title="Escolher cidade e importar bairros"
              >
                {importandoBairrosCidade ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{importandoBairrosCidade ? 'Importando...' : 'Importar da cidade'}</span>
              </button>
            )}
            <button
              onClick={() =>
                setBairroModal({
                  nome: '',
                  taxaEntrega: 5.0,
                  tempoMedioMin: 25,
                  ativo: true,
                })
              }
              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Bairro</span>
            </button>
          </>
        )}
      </TopBarActions>

      {abaAtiva === 'EQUIPE' && (
        <TopBarTabs>
          <SegmentedTabs
            tabs={[
              { id: 'COLABORADORES', label: 'Colaboradores', badge: colaboradores.length },
              ...(podeGerenciarUsuarios
                ? [
                    { id: 'USUARIOS' as const, label: 'Usuários', badge: usuarios.length },
                    { id: 'CARGOS' as const, label: 'Cargos' },
                  ]
                : []),
            ]}
            activeTab={podeGerenciarUsuarios ? subAbaEquipe : 'COLABORADORES'}
            onChange={(tab) => {
              if (!podeGerenciarUsuarios && tab !== 'COLABORADORES') return;
              setSubAbaEquipe(tab);
              const destino =
                tab === 'USUARIOS' ? 'cad_usuarios' : tab === 'CARGOS' ? 'cad_cargos' : 'cad_colaboradores';
              if (activeTab !== destino) setActiveTab(destino);
            }}
            variant="topbar"
            size="sm"
          />
        </TopBarTabs>
      )}

      {abaAtiva === 'TABELAS' && (
        <TabelasPrecoCadastro
          produtos={produtos}
          podeEditar={podeEditarRegras}
          busca={busca}
          empresaAtual={empresaRef}
          onAtualizarEmpresa={onAtualizarEmpresa}
          onSalvarProduto={onSalvarProduto}
        />
      )}

      {/* ========================================================================= */}
      {/* ABA 1: PRODUTOS                                                          */}
      {/* ========================================================================= */}
      {abaAtiva === 'PRODUTOS' && (
        <div className="space-y-3">
          {produtosFiltrados.length === 0 ? (
            <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
              <Package className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <p className="text-base font-bold text-slate-700 dark:text-slate-200">Nenhum produto encontrado</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Ajuste os filtros de pesquisa ou cadastre um novo produto.</p>
            </div>
          ) : (
            <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-2 empty:hidden">
                <ExcelFilterBadgeBar grid={excelProdutos} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className={TABLE_THEAD_CLASS}>
                    <tr>
                      <ExcelTh label="★" colKey="favorito" grid={excelProdutos} align="center" />
                      <ExcelTh label="Código" colKey="codigo" grid={excelProdutos} />
                      <ExcelTh label="Produto" colKey="nome" grid={excelProdutos} />
                      <ExcelTh label="Categoria" colKey="categoria" grid={excelProdutos} />
                      {temVasilhames && <ExcelTh label="Casco" colKey="casco" grid={excelProdutos} />}
                      {tabelasPreco.map((tab) => (
                        <React.Fragment key={tab.id}>
                          <ExcelTh
                            label={tab.nome}
                            colKey={`tabela_${tab.id}`}
                            grid={excelProdutos}
                            align="right"
                          />
                        </React.Fragment>
                      ))}
                      <ExcelTh label="Custo" colKey="custo" grid={excelProdutos} align="right" />
                      {temVasilhames && (
                        <ExcelTh label="Completo" colKey="completo" grid={excelProdutos} align="right" />
                      )}
                      <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                    {excelProdutos.pagedRows.length === 0 ? (
                      <TableEmptyRow
                        colSpan={6 + tabelasPreco.length + (temVasilhames ? 2 : 0)}
                        hasActiveFilters={excelProdutos.hasActiveFilters}
                        onClearFilters={excelProdutos.clearAllFilters}
                        emptyMessage="Nenhum produto encontrado."
                      />
                    ) : excelProdutos.pagedRows.map((prod) => {
                      const acoesProd: RowActionItem[] = [];
                      if (temProducao && prod.tipoItem === 'PRODUTO_FINAL') {
                        acoesProd.push({
                          label: 'Receita / Ficha Técnica',
                          icon: <ChefHat className="w-3.5 h-3.5" />,
                          variant: 'warning',
                          onClick: () => {
                            setAbaProdutoModal('composicao');
                            setProdutoModal({ ...prod, tipoItem: 'PRODUTO_FINAL' });
                          },
                        });
                      }
                      acoesProd.push({
                        label: 'Excluir Produto',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        variant: 'danger',
                        onClick: async () => {
                          const ok = await confirmDialog({
                            titulo: 'Excluir Produto?',
                            mensagem: `Deseja realmente excluir o produto "${prod.nome}"?`,
                            textoConfirmar: 'Excluir',
                            variante: 'perigo',
                          });
                          if (ok) onExcluirProduto(prod.id);
                        },
                      });
                      return (
                      <tr
                        key={prod.id}
                        className={`${TABLE_TR_CLASS} group`}
                      >
                        <td className={`${TABLE_TD_CLASS} text-center`}>
                          <button
                            type="button"
                            onClick={() => handleToggleMaisUtilizado(prod)}
                            className={`p-0.5 rounded transition-colors ${
                              prod.maisUtilizado
                                ? 'text-amber-500 hover:text-amber-600'
                                : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'
                            }`}
                            title={prod.maisUtilizado ? 'Item Mais Utilizado (Clique para desmarcar)' : 'Marcar como Mais Utilizado'}
                          >
                            <Star className={`w-3.5 h-3.5 ${prod.maisUtilizado ? 'fill-amber-400' : ''}`} />
                          </button>
                        </td>
                        <td className={TABLE_TD_CLASS}>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                            {prod.codigo}
                          </span>
                        </td>
                        <td className={TABLE_TD_CLASS}>
                          <span className="font-bold text-slate-900 dark:text-white text-xs truncate max-w-[200px] block" title={prod.nome}>
                            {prod.nome}
                          </span>
                        </td>
                        <td className={TABLE_TD_CLASS}>
                          <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px] uppercase">
                            {prod.categoria || 'OUTROS'}
                          </span>
                        </td>
                        {temVasilhames && (
                          <td className={`${TABLE_TD_CLASS} text-slate-500 dark:text-slate-400 text-[11px]`}>
                            {prod.tipoVasilhame && prod.tipoVasilhame !== 'NENHUM' ? prod.tipoVasilhame : '—'}
                          </td>
                        )}
                        {tabelasPreco.map((tab) => {
                          const val = obterPrecoProdutoTabela(prod, tab.id);
                          return (
                            <td key={tab.id} className={`${TABLE_TD_CLASS} text-right tabular-nums`}>
                              {val != null && (tab.id === 'DELIVERY' || Number(val) > 0) ? (
                                <span
                                  className={`font-black text-xs ${
                                    tab.id === 'DELIVERY'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : tab.id === 'BALCAO'
                                      ? 'text-blue-600 dark:text-blue-400'
                                      : tab.id === 'ATACADO'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-purple-600 dark:text-purple-400'
                                  }`}
                                >
                                  {formatarMoeda(Number(val))}
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[11px]">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className={`${TABLE_TD_CLASS} text-right tabular-nums`}>
                          {podeEditarRegras && prod.precoCusto ? (
                            <span className="font-bold text-slate-600 dark:text-slate-400 text-xs">
                              {formatarMoeda(prod.precoCusto)}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">—</span>
                          )}
                        </td>
                        {temVasilhames && (
                          <td className={`${TABLE_TD_CLASS} text-right tabular-nums`}>
                            {prod.permiteVendaCasco ? (
                              <span className="font-black text-blue-600 dark:text-blue-400 text-xs">
                                {formatarMoeda(prod.precoCompleto)}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[11px]">—</span>
                            )}
                          </td>
                        )}
                        <td className={`${TABLE_TD_CLASS} text-right`}>
                          <RowActionMenu
                            primary={{
                              label: 'Editar',
                              icon: <Edit className="w-3 h-3" />,
                              onClick: () => {
                                setAbaProdutoModal('dados');
                                setProdutoModal({ ...prod, tipoItem: prod.tipoItem || 'REVENDA' });
                              },
                            }}
                            items={acoesProd}
                          />
                        </td>
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>
            <DataTableFooter
              grid={excelProdutos}
              exportFilename="produtos"
              exportColumns={[
                { label: 'Código', colKey: 'codigo' },
                { label: 'Produto', colKey: 'nome' },
                { label: 'Categoria', colKey: 'categoria' },
                { label: 'Custo', colKey: 'custo' },
              ]}
            />
          </div>
        )}
      </div>
    )}

      {/* ========================================================================= */}
      {/* ABA 2: CLIENTES                                                           */}
      {/* ========================================================================= */}
      {abaAtiva === 'CLIENTES' && (
        clientesFiltrados.length === 0 ? (
          <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
            <Users className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-base font-bold text-slate-700 dark:text-slate-200">Nenhum cliente encontrado</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Ajuste os filtros ou cadastre um novo cliente.</p>
          </div>
        ) : (
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
            <div className="p-2 empty:hidden">
              <ExcelFilterBadgeBar grid={excelClientes} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={TABLE_THEAD_CLASS}>
                  <tr>
                    <ExcelTh label="Cliente" colKey="nome" grid={excelClientes} />
                    <ExcelTh label="Telefone" colKey="telefone" grid={excelClientes} />
                    <ExcelTh label="Endereço" colKey="endereco" grid={excelClientes} />
                    <ExcelTh label="Bairro" colKey="bairro" grid={excelClientes} />
                    {temVasilhames && <ExcelTh label="Cascos" colKey="cascos" grid={excelClientes} align="center" />}
                    <ExcelTh label="Pedidos" colKey="pedidos" grid={excelClientes} align="center" />
                    <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                  {excelClientes.pagedRows.length === 0 ? (
                    <TableEmptyRow
                      colSpan={6 + (temVasilhames ? 1 : 0)}
                      hasActiveFilters={excelClientes.hasActiveFilters}
                      onClearFilters={excelClientes.clearAllFilters}
                      emptyMessage="Nenhum cliente encontrado."
                    />
                  ) : excelClientes.pagedRows.map((cli) => (
                    <tr
                      key={cli.id}
                      className={`${TABLE_TR_CLASS} group`}
                    >
                      <td className={TABLE_TD_CLASS}>
                        <span className="font-bold text-slate-900 dark:text-white text-xs truncate max-w-[180px] block" title={cli.nome}>
                          {cli.nome}
                        </span>
                      </td>
                      <td className={TABLE_TD_CLASS}>
                        <span className="text-blue-600 dark:text-blue-400 font-bold inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 shrink-0" />
                          <span>{cli.telefone}</span>
                        </span>
                      </td>
                      <td className={`${TABLE_TD_CLASS} max-w-[200px] truncate`}>
                        <span className="text-slate-800 dark:text-slate-200" title={`${cli.endereco || ''}${cli.numero ? `, ${cli.numero}` : ''}`}>
                          {cli.endereco}{cli.numero ? `, ${cli.numero}` : ''}
                        </span>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-slate-600 dark:text-slate-300 font-semibold`}>
                        {cli.bairroNome || '—'}
                      </td>
                      {temVasilhames && (
                        <td className={`${TABLE_TD_CLASS} text-center`}>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                            {textoSaldoCasco(unificarSaldoCasco(cli.vasilhamesComCliente, cli.vasilhamesPendentes))}
                          </span>
                        </td>
                      )}
                      <td className={`${TABLE_TD_CLASS} text-center tabular-nums`}>
                        <span className="text-slate-500 dark:text-slate-400 font-semibold text-xs">
                          {cli.totalPedidos || 0}
                        </span>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right`}>
                        <RowActionMenu
                          primary={{
                            label: 'Editar',
                            icon: <Edit className="w-3 h-3" />,
                            onClick: () => {
                              setStatusCnpjInfo(null);
                              setClienteModal({
                                ...cli,
                                cidade: cli.cidade || cidadePadraoEmpresa,
                                estado: cli.estado || ufPadraoEmpresa,
                              });
                            },
                          }}
                          items={[
                            {
                              label: 'Extrato de Cashback',
                              icon: <History className="w-3.5 h-3.5" />,
                              variant: 'success',
                              onClick: () => abrirExtratoCliente(cli),
                            },
                            {
                              label: 'Excluir Cliente',
                              icon: <Trash2 className="w-3.5 h-3.5" />,
                              variant: 'danger',
                              onClick: async () => {
                                const ok = await confirmDialog({
                                  titulo: 'Excluir Cliente?',
                                  mensagem: `Deseja realmente excluir o cliente "${cli.nome}"?`,
                                  textoConfirmar: 'Excluir',
                                  variante: 'perigo',
                                });
                                if (ok) onExcluirCliente(cli.id);
                              },
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DataTableFooter
              grid={excelClientes}
              exportFilename="clientes"
              exportColumns={[
                { label: 'Cliente', colKey: 'nome' },
                { label: 'Telefone', colKey: 'telefone' },
                { label: 'Endereço', colKey: 'endereco' },
                { label: 'Bairro', colKey: 'bairro' },
                { label: 'Pedidos', colKey: 'pedidos' },
              ]}
            />
          </div>
        )
      )}

      {/* ========================================================================= */}
      {/* ABA 3: EQUIPE & ACESSOS (COLABORADORES + ENTREGADORES + USUÁRIOS)        */}
      {/* ========================================================================= */}
      {abaAtiva === 'EQUIPE' && (
        <div className="space-y-3">
          {subTabsEquipe.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedTabs
                tabs={subTabsEquipe}
                activeTab={subAbaEquipe}
                onChange={(sub) => {
                  setSubAbaEquipe(sub);
                  setBusca('');
                }}
                size="sm"
              />
            </div>
          )}

          {subAbaEquipe === 'ENTREGADORES' && (
            <div className="space-y-3">
              {entregadoresFiltrados.length === 0 ? (
                <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
                  <Truck className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                  <p className="text-base font-bold text-slate-700 dark:text-slate-200">Nenhum entregador encontrado</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Cadastre entregadores para despachar rotas e controlar entregas.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setEntregadorModal({
                        nome: '',
                        telefone: '',
                        veiculo: 'Moto (Padrão)',
                        placa: '',
                        status: 'DISPONIVEL',
                        bateriaNivel: 100,
                      })
                    }
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs transition-all"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Novo Entregador</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {entregadoresFiltrados.map((ent) => (
                    <div
                      key={ent.id}
                      className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                            <Truck className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="font-black text-slate-900 dark:text-white text-sm">{ent.nome}</h4>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {ent.veiculo || 'Veículo padrão'}{ent.placa ? ` • ${ent.placa}` : ''}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            ent.status === 'EM_ROTA'
                              ? 'bg-sky-100 text-sky-800'
                              : ent.status === 'DISPONIVEL'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {ent.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-2">
                        <span className="flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {ent.telefone || 'Sem telefone'}
                        </span>
                        <span className="font-bold">
                          {ent.pedidosAtivosCount || 0} em rota
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEntregadorModal({ ...ent })}
                          className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-[11px] flex items-center gap-1 transition-colors"
                        >
                          <Edit className="w-3 h-3" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirmDialog({
                              titulo: 'Excluir Entregador',
                              mensagem: `Deseja excluir o entregador "${ent.nome}"?`,
                              textoConfirmar: 'Excluir',
                              variante: 'perigo',
                            });
                            if (!ok) return;
                            try {
                              await onExcluirEntregador(ent.id);
                              exibirNotificacao('sucesso', 'Entregador removido com sucesso!');
                            } catch (err: any) {
                              exibirNotificacao('erro', err?.message || 'Erro ao remover entregador');
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-[11px] flex items-center gap-1 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          Excluir
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {subAbaEquipe === 'COLABORADORES' && (
            <GestaoColaboradores
              colaboradores={colaboradores}
              usuarios={usuarios}
              buscaExterno={busca}
              onSaveColaborador={onSalvarColaborador}
              onDeleteColaborador={onExcluirColaborador}
            />
          )}

          {subAbaEquipe === 'USUARIOS' && podeGerenciarUsuarios && usuarioLogado && (
            <GestaoUsuarios
              usuarios={usuarios}
              colaboradores={colaboradores}
              entregadores={entregadores}
              usuarioLogado={usuarioLogado}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              isSuperAdmin={isSuperAdmin}
              pedidosPendentesCount={pedidosPendentesCount}
              pedidosEmRotaCount={pedidosEmRotaCount}
              pedidosEntreguesCount={pedidosEntreguesCount}
              onSalvarUsuario={onSalvarUsuario}
              onToggleAtivo={onToggleAtivoUsuario}
              onExcluirUsuario={onExcluirUsuario}
              embeddedInCadastros
              buscaExterna={busca}
            />
          )}

          {subAbaEquipe === 'CARGOS' && podeGerenciarUsuarios && usuarioLogado && (
            <GestaoCargos
              usuarios={usuarios}
              usuarioLogado={usuarioLogado}
              buscaExterna={busca}
              onRolesChanged={onClienteAtualizado}
            />
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 4: BAIRROS & TAXAS                                                   */}
      {/* ========================================================================= */}
      {abaAtiva === 'BAIRROS' && (
        bairrosFiltrados.length === 0 ? (
          <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
            <MapPin className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-base font-bold text-slate-700 dark:text-slate-200">Nenhum bairro cadastrado</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Cadastre as regiões e taxas de entrega atendidas.</p>
          </div>
        ) : (
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
            <div className="p-2 empty:hidden">
              <ExcelFilterBadgeBar grid={excelBairros} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className={TABLE_THEAD_CLASS}>
                  <tr>
                    <ExcelTh label="Bairro Atendido" colKey="nome" grid={excelBairros} />
                    <ExcelTh label="Tempo Médio" colKey="tempoMedio" grid={excelBairros} align="center" />
                    <ExcelTh label="Status" colKey="status" grid={excelBairros} align="center" />
                    <ExcelTh label="Taxa de Entrega" colKey="taxa" grid={excelBairros} align="right" />
                    <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                  {excelBairros.pagedRows.length === 0 ? (
                    <TableEmptyRow
                      colSpan={5}
                      hasActiveFilters={excelBairros.hasActiveFilters}
                      onClearFilters={excelBairros.clearAllFilters}
                      emptyMessage="Nenhum bairro encontrado."
                    />
                  ) : excelBairros.pagedRows.map((b) => (
                    <tr
                      key={b.id}
                      className={`${TABLE_TR_CLASS} group`}
                    >
                      <td className="py-1.5 px-3">
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          <span className="font-bold text-slate-900 dark:text-white text-xs">
                            {b.nome}
                          </span>
                        </div>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 text-xs">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{b.tempoMedioMin} min</span>
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            b.ativo !== false
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {b.ativo !== false ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <span className="font-black text-emerald-600 dark:text-emerald-400 text-xs">
                          {formatarMoeda(b.taxaEntrega)}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setBairroModal({ ...b })}
                            title="Editar bairro"
                            className="p-1 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              const ok = await confirmDialog({
                                titulo: 'Excluir Bairro?',
                                mensagem: `Deseja realmente excluir o bairro "${b.nome}"?`,
                                textoConfirmar: 'Excluir',
                                variante: 'perigo',
                              });
                              if (ok) onExcluirBairro(b.id);
                            }}
                            title="Excluir bairro"
                            className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DataTableFooter
              grid={excelBairros}
              exportFilename="bairros-e-taxas"
              exportColumns={[
                { label: 'Bairro', colKey: 'nome' },
                { label: 'Tempo Médio (min)', colKey: 'tempoMedio' },
                { label: 'Status', colKey: 'status' },
                { label: 'Taxa de Entrega', colKey: 'taxa' },
              ]}
            />
          </div>
        )
      )}

      {/* ========================================================================= */}
      {/* ABA: FROTA DE VEÍCULOS                                                    */}
      {/* ========================================================================= */}
      {abaAtiva === 'VEICULOS' && (
        <GestaoVeiculos
          veiculos={veiculos}
          buscaExterno={busca}
          onSaveVeiculo={onSalvarVeiculo}
          onDeleteVeiculo={onExcluirVeiculo}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL PRODUTO                                                            */}
      {/* ========================================================================= */}
      <ModalProduto
        produto={produtoModal}
        initialTab={abaProdutoModal}
        produtos={produtos}
        tabelasPreco={tabelasPreco}
        rolesProducao={rolesProducao}
        temProducao={temProducao}
        temVasilhames={temVasilhames}
        podeEditarRegras={podeEditarRegras}
        onClose={() => setProdutoModal(null)}
        onSave={onSalvarProduto}
      />

      {modalLoteImagensAberto && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden text-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-amber-500" />
                  Preencher Fotos do Catálogo Online em Lote
                </h3>
                <p className="text-[11px] text-slate-500">
                  Revise as imagens sugeridas pela descrição de cada produto antes de salvar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalLoteImagensAberto(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-3">
              {carregandoLoteImagens && (
                <div className="p-3 rounded-xl bg-blue-50 text-blue-800 font-bold flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Buscando imagens na internet pela descrição dos produtos...</span>
                </div>
              )}

              {loteImagens.map((item, idx) => (
                <div key={item.produto.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-black text-slate-900 dark:text-white">{rotuloProduto(item.produto)}</span>
                      {item.produto.descricao && (
                        <p className="text-[11px] text-slate-500 truncate max-w-md">{item.produto.descricao}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setLoteImagens((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, selecionadaUrl: null } : row))
                        )
                      }
                      className="text-[11px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                    >
                      Pular
                    </button>
                  </div>

                  {item.candidatas.length > 0 ? (
                    <div className="grid grid-cols-5 gap-2">
                      {item.candidatas.map((cand, cIdx) => {
                        const selecionada = item.selecionadaUrl === cand.url;
                        return (
                          <button
                            key={cand.url + cIdx}
                            type="button"
                            onClick={() =>
                              setLoteImagens((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, selecionadaUrl: cand.url } : row))
                              )
                            }
                            className={`rounded-lg overflow-hidden border bg-white cursor-pointer transition-all ${
                              selecionada ? 'border-emerald-600 ring-2 ring-emerald-400' : 'border-slate-200 opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img src={cand.thumbUrl} alt={cand.title} className="w-full h-16 object-cover" />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    !carregandoLoteImagens && (
                      <p className="text-[11px] text-slate-400 italic">Nenhuma imagem encontrada automaticamente.</p>
                    )
                  )}
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalLoteImagensAberto(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={salvandoLoteImagens || carregandoLoteImagens}
                onClick={aplicarLoteImagens}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black flex items-center gap-1.5 cursor-pointer"
              >
                {salvandoLoteImagens ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>{salvandoLoteImagens ? 'Importando...' : 'Aplicar Selecionadas'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL CLIENTE                                                            */}
      {/* ========================================================================= */}
      {clienteModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in">
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                    {clienteModal.id ? `Editar: ${clienteModal.nome}` : 'Cadastrar Novo Cliente / Empresa'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Com preenchimento automático por CNPJ (Receita) e CEP (Correios)
                  </p>
                </div>
              </div>
              <button onClick={() => setClienteModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarCliente} className="p-5 flex flex-col gap-4 text-xs overflow-y-auto">
              <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800">
                {([
                  ['cadastro', 'Cadastro'],
                  ['endereco', 'Endereço'],
                  ['recorrencia', 'Recorrência'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAbaCliente(id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black ${
                      abaCliente === id ? 'bg-slate-900 text-white' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col md:flex-row gap-5">
                
                {/* ESQUERDA: DADOS E ENDEREÇO (2/3) */}
                <div className={`w-full space-y-4 ${abaCliente === 'endereco' ? 'md:w-[60%]' : ''}`}>
                  
                  {/* Bloco 1: Identificação */}
                  <div className={`p-3.5 rounded-2xl bg-gradient-to-r from-blue-50/90 to-indigo-50/60 dark:from-blue-950/40 dark:to-indigo-950/30 border border-blue-100 dark:border-blue-900/50 shadow-xs ${abaCliente === 'cadastro' ? '' : 'hidden'}`}>
                    <label className="font-black text-blue-950 dark:text-blue-200 flex items-center gap-1.5 text-xs mb-2.5">
                      <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>Identificação do Cliente</span>
                    </label>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div className="relative">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">CPF / CNPJ</label>
                        <input
                          type="text"
                          value={clienteModal.cpfCnpj || ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const formatted = formatarCpfCnpj(raw);
                            setClienteModal({ ...clienteModal, cpfCnpj: formatted });
                            const clean = apenasDigitos(raw);
                            if (erroCnpjInfo) setErroCnpjInfo(null);
                            if (clean.length === 14 && !consultandoCnpj) {
                              handleConsultarCnpjCliente(clean);
                            }
                          }}
                          placeholder="CPF ou CNPJ"
                          className="w-full p-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold text-xs focus:ring-2 focus:ring-blue-500"
                        />
                        {consultandoCnpj && (
                          <div className="absolute right-2 top-7 flex items-center gap-1 text-blue-600">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          </div>
                        )}
                      </div>
                      
                      <div className="sm:col-span-1 lg:col-span-2">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nome Completo / Razão Social *</label>
                        <input
                          type="text"
                          required
                          value={clienteModal.nome || ''}
                          onChange={(e) => setClienteModal({ ...clienteModal, nome: e.target.value.toUpperCase() })}
                          placeholder="Ex: Maria Aparecida"
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block font-bold text-slate-700 dark:text-slate-300">Telefone *</label>
                          {infoDdd && (
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                              {infoDdd}
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          required
                          value={clienteModal.telefone || ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            const formatted = formatarTelefone(raw);
                            setClienteModal({ ...clienteModal, telefone: formatted });
                            const digitos = apenasDigitos(raw);
                            if (digitos.length >= 2) {
                              const ddd = digitos.substring(0, 2);
                              handleConsultarDddCliente(ddd);
                            }
                          }}
                          placeholder="(11) 98765-4321"
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                        />
                      </div>
                      
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">E-mail (Opcional)</label>
                        <input
                          type="email"
                          value={clienteModal.email || ''}
                          onChange={(e) => setClienteModal({ ...clienteModal, email: e.target.value.toUpperCase() })}
                          placeholder="cliente@empresa.com.br"
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Status</label>
                        <select
                          value={clienteModal.status || 'ATIVO'}
                          onChange={(e) => setClienteModal({ ...clienteModal, status: e.target.value as 'ATIVO' | 'INATIVO' })}
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-black"
                        >
                          <option value="ATIVO">✅ ATIVO</option>
                          <option value="INATIVO">❌ INATIVO</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Bloco 2: Endereço */}
                  <div className={`space-y-3 ${abaCliente === 'cadastro' ? 'hidden' : ''}`}>
                    <div className={`grid grid-cols-12 gap-2 ${abaCliente === 'endereco' ? '' : 'hidden'}`}>
                      <div className="col-span-12 sm:col-span-4">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                          <span>CEP</span>
                          <span className="text-[9px] text-blue-600 dark:text-blue-400 font-bold">Auto</span>
                        </label>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={clienteModal.cep || ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const formatted = formatarCep(raw);
                              setClienteModal({ ...clienteModal, cep: formatted });
                              const clean = apenasDigitos(raw);
                              if (clean.length === 8 && !consultandoCep) {
                                handleConsultarCepCliente(clean);
                              }
                            }}
                            placeholder="01001-000"
                            className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleConsultarCepCliente(apenasDigitos(clienteModal.cep || ''))}
                            disabled={consultandoCep}
                            className="px-2.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                          >
                            {consultandoCep ? <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> : <Search className="w-4 h-4 text-slate-600 dark:text-slate-400" />}
                          </button>
                        </div>
                      </div>
                      <div className="col-span-12 sm:col-span-8 relative">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Endereço (Rua / Av) *</label>
                        <input
                          type="text"
                          required
                          value={clienteModal?.endereco || ""}
                          onChange={(e) => handleRuaChange(e.target.value)}
                          onFocus={() => { if (sugestoesEndereco.length > 0) setMostrarSugestoes(true); }}
                          onBlur={() => setTimeout(() => setMostrarSugestoes(false), 200)}
                          placeholder="Rua das Palmeiras"
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                        />
                        {buscandoSugestoes && (
                          <div className="absolute right-3 top-10">
                            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                          </div>
                        )}
                        {mostrarSugestoes && (
                          <ul className="absolute z-50 mt-1 w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700 text-xs">
                            {sugestoesEndereco.map((sug, i) => (
                              <li 
                                key={i}
                                onClick={() => selecionarSugestaoEndereco(sug)}
                                className="px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer flex flex-col"
                              >
                                <span className="font-bold text-slate-800 dark:text-slate-200">{sug.logradouro}</span>
                                <span className="text-slate-500 dark:text-slate-400">{sug.bairro} - {sug.cep}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-4 sm:col-span-3">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Número *</label>
                        <input
                          type="text"
                          required
                          value={clienteModal.numero || ''}
                          onChange={(e) => setClienteModal({ ...clienteModal, numero: e.target.value.toUpperCase() })}
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                        />
                      </div>
                      <div className="col-span-8 sm:col-span-5">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Bairro de Entrega *</label>
                        <select
                          value={clienteModal.bairroId || bairros[0]?.id}
                          onChange={(e) => {
                            const b = bairros.find((bx) => bx.id === e.target.value);
                            setClienteModal({ ...clienteModal, bairroId: e.target.value, bairroNome: b?.nome || '' });
                          }}
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                        >
                          {bairros.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
                        </select>
                      </div>
                      <div className="col-span-8 sm:col-span-4">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Cidade / UF</label>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={clienteModal.cidade ?? cidadePadraoEmpresa}
                            onChange={(e) => setClienteModal({ ...clienteModal, cidade: e.target.value.toUpperCase() })}
                            className="w-full px-2 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium min-w-0"
                          />
                          <input
                            type="text"
                            maxLength={2}
                            value={clienteModal.estado ?? ufPadraoEmpresa}
                            onChange={(e) => setClienteModal({ ...clienteModal, estado: e.target.value.toUpperCase() })}
                            className="w-10 px-1 py-2.5 text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white uppercase font-bold shrink-0"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-12 sm:col-span-7">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Complemento</label>
                        <input
                          type="text"
                          value={clienteModal.complemento || ''}
                          onChange={(e) => setClienteModal({ ...clienteModal, complemento: e.target.value.toUpperCase() })}
                          placeholder="APTO 42"
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="col-span-12 sm:col-span-3">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Ponto de Referência</label>
                        <input
                          type="text"
                          value={clienteModal.referencia || ''}
                          onChange={(e) => setClienteModal({ ...clienteModal, referencia: e.target.value.toUpperCase() })}
                          placeholder="Ex: Em frente ao mercado..."
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    {/* Bloco 3: Pedido Recorrente (Assinatura / Entrega Programada) */}
                    <div className={`p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2 ${abaCliente === 'recorrencia' ? '' : 'hidden'}`}>
                      <div className="flex items-center justify-between">
                        <label className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-amber-600" />
                          <span>Pedido Recorrente / Assinatura</span>
                        </label>
                        <div className="flex items-center gap-2">
                          {clienteModal.pedidoRecorrente ? (
                            <button
                              type="button"
                              onClick={() => setClienteModal({ ...clienteModal, pedidoRecorrente: null })}
                              className="text-[11px] font-bold text-rose-600 hover:underline"
                            >
                              Remover Recorrência
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setClienteModal({
                                  ...clienteModal,
                                  pedidoRecorrente: {
                                    ativo: true,
                                    diaSemana: 1,
                                    diasSemana: [1],
                                    intervaloDias: 7,
                                    hora: '09:00',
                                    itens: produtos[0]
                                      ? [{ produtoId: produtos[0].id, tipoVenda: 'RECARGA', quantidade: 1 }]
                                      : [],
                                    formaPagamento: 'DINHEIRO',
                                  },
                                })
                              }
                              className="text-[11px] font-bold text-amber-800 hover:underline"
                            >
                              + Configurar Recorrência
                            </button>
                          )}
                        </div>
                      </div>

                      {clienteModal.pedidoRecorrente && (
                        <div className="space-y-2 pt-1 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1">
                            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((diaNome, dIdx) => {
                              const rec = clienteModal.pedidoRecorrente as PedidoRecorrente;
                              const dias = rec.diasSemana || [rec.diaSemana];
                              const marcado = dias.includes(dIdx);
                              return (
                                <button
                                  key={dIdx}
                                  type="button"
                                  onClick={() => {
                                    const novosDias = marcado
                                      ? dias.filter((d) => d !== dIdx)
                                      : [...dias, dIdx].sort();
                                    const finalDias = novosDias.length > 0 ? novosDias : [dIdx];
                                    setClienteModal({
                                      ...clienteModal,
                                      pedidoRecorrente: {
                                        ...rec,
                                        diaSemana: finalDias[0],
                                        diasSemana: finalDias,
                                      },
                                    });
                                  }}
                                  className={`px-2 py-0.5 rounded font-bold border ${
                                    marcado
                                      ? 'bg-amber-600 text-white border-amber-700'
                                      : 'bg-white text-slate-600 border-slate-300'
                                  }`}
                                >
                                  {diaNome}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600">Horário</label>
                              <input
                                type="time"
                                value={clienteModal.pedidoRecorrente.hora || '09:00'}
                                onChange={(e) =>
                                  setClienteModal({
                                    ...clienteModal,
                                    pedidoRecorrente: { ...clienteModal.pedidoRecorrente!, hora: e.target.value },
                                  })
                                }
                                className="w-full p-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600">Intervalo (dias)</label>
                              <input
                                type="number"
                                min="1"
                                placeholder="Ex: 7, 15, 30"
                                value={clienteModal.pedidoRecorrente.intervaloDias ?? ''}
                                onChange={(e) =>
                                  setClienteModal({
                                    ...clienteModal,
                                    pedidoRecorrente: {
                                      ...clienteModal.pedidoRecorrente!,
                                      intervaloDias: e.target.value ? Number(e.target.value) : undefined,
                                    },
                                  })
                                }
                                className="w-full p-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-600">Produto Padrão</label>
                              <select
                                value={clienteModal.pedidoRecorrente.itens?.[0]?.produtoId || ''}
                                onChange={(e) =>
                                  setClienteModal({
                                    ...clienteModal,
                                    pedidoRecorrente: {
                                      ...clienteModal.pedidoRecorrente!,
                                      itens: [{ produtoId: e.target.value, tipoVenda: 'RECARGA', quantidade: 1 }],
                                    },
                                  })
                                }
                                className="w-full p-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                              >
                                {produtos
                                  .filter((p) => p.tipoItem !== 'INSUMO_MATERIA_PRIMA')
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {rotuloProduto(p)}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                </div>
                
                {/* DIREITA: MAPA E AVISOS (1/3) */}
                <div className={`w-full md:w-[40%] flex flex-col gap-3 ${abaCliente === 'endereco' ? '' : 'hidden'}`}>
                  
                  {/* Alertas CNPJ */}
                  {clienteModal.cpfCnpj && validarCpfCnpjOpcional(clienteModal.cpfCnpj) && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-300 border border-rose-200 dark:border-rose-800 flex gap-2 items-start font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 mt-0.5 shrink-0" />
                      <span>{validarCpfCnpjOpcional(clienteModal.cpfCnpj)}</span>
                    </div>
                  )}
                  {clienteModal.cpfCnpj && isCnpj(clienteModal.cpfCnpj) && !validarCpfCnpjOpcional(clienteModal.cpfCnpj) && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex gap-2 items-start">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-500 mt-0.5 shrink-0" />
                      <span><strong>CNPJ:</strong> Preenchimento da Receita.</span>
                    </div>
                  )}
                  {clienteModal.cpfCnpj && isCpf(clienteModal.cpfCnpj) && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-300 border border-sky-200 dark:border-sky-800 flex gap-2 items-start">
                      <Users className="w-3.5 h-3.5 text-sky-600 dark:text-sky-500 mt-0.5 shrink-0" />
                      <span><strong>CPF:</strong> Nome/Tel manuais. Preencha o CEP para o endereço.</span>
                    </div>
                  )}
                  {erroCnpjInfo && (
                    <div className="text-[10px] px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-800 flex gap-2 items-start">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                      <span>CNPJ não localizado. Preencha manualmente.</span>
                    </div>
                  )}

                  {/* Mapa */}
                  <div className="flex-1 min-h-[220px] flex flex-col">
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">Localização Exata</label>
                    <div className="flex-1 w-full relative">
                      <LocationPickerMap
                        lat={clienteModal.lat || -23.55052}
                        lng={clienteModal.lng || -46.633308}
                        enderecoCompleto={`${clienteModal.endereco || ''}, ${clienteModal.numero || ''}, ${bairros.find(b => b.id === clienteModal.bairroId)?.nome || ''}, ${clienteModal.cidade || ''} - ${clienteModal.estado || ''}`}
                        onChangeLocation={(lat, lng) => {
                          setClienteModal({ ...clienteModal, lat, lng });
                        }}
                      />
                    </div>
                  </div>

                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2 mt-1">
                <button
                  type="button"
                  onClick={() => setClienteModal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black shadow-md flex items-center gap-1.5 transition-colors"
                >
                  <Check className="w-4 h-4" />
                  <span>{salvando ? 'Salvando...' : 'Salvar Cliente'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL ENTREGADOR                                                         */}
      {/* ========================================================================= */}
      {entregadorModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in">
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between shrink-0">
              <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                {entregadorModal.id ? `Editar: ${entregadorModal.nome}` : 'Novo Colaborador / Entregador'}
              </h3>
              <button onClick={() => setEntregadorModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarEntregador} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nome *</label>
                <input
                  type="text"
                  required
                  value={entregadorModal.nome || ''}
                  onChange={(e) => setEntregadorModal({ ...entregadorModal, nome: e.target.value.toUpperCase() })}
                  placeholder="Ex: Carlos Oliveira"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Telefone</label>
                  <input
                    type="text"
                    value={entregadorModal.telefone || ''}
                    onChange={(e) =>
                      setEntregadorModal({ ...entregadorModal, telefone: formatarTelefone(e.target.value) })
                    }
                    placeholder="(11) 98888-1111"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">CPF</label>
                  <input
                    type="text"
                    value={entregadorModal.cpf || ''}
                    onChange={(e) =>
                      setEntregadorModal({ ...entregadorModal, cpf: formatarCpfCnpj(e.target.value) })
                    }
                    placeholder="000.000.000-00"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">RG</label>
                  <input
                    type="text"
                    value={entregadorModal.rg || ''}
                    onChange={(e) => setEntregadorModal({ ...entregadorModal, rg: e.target.value.toUpperCase() })}
                    placeholder="0.000.000"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nº CNH</label>
                  <input
                    type="text"
                    value={entregadorModal.cnh || ''}
                    onChange={(e) =>
                      setEntregadorModal({ ...entregadorModal, cnh: apenasDigitos(e.target.value).slice(0, 11) })
                    }
                    placeholder="00000000000"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Categoria CNH</label>
                  <select
                    value={entregadorModal.categoriaCnh || ''}
                    onChange={(e) => setEntregadorModal({ ...entregadorModal, categoriaCnh: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="">Selecione</option>
                    <option value="A">A (Moto)</option>
                    <option value="B">B (Carro)</option>
                    <option value="AB">AB (Moto e Carro)</option>
                    <option value="C">C (Caminhão)</option>
                    <option value="D">D (Passageiros)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Validade CNH</label>
                  <input
                    type="date"
                    value={entregadorModal.validadeCnh || ''}
                    onChange={(e) => setEntregadorModal({ ...entregadorModal, validadeCnh: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {veiculos.length > 0 && (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Selecionar Veículo Cadastrado na Frota (Opcional)
                  </label>
                  <select
                    value={veiculos.find((v) => v.placa === entregadorModal.placa)?.id || ''}
                    onChange={(e) => {
                      const vec = veiculos.find((v) => v.id === e.target.value);
                      if (vec) {
                        setEntregadorModal({
                          ...entregadorModal,
                          veiculo: `${vec.modelo} (${vec.tipo})`,
                          placa: vec.placa,
                          veiculoIdAtual: vec.id,
                        });
                      }
                    }}
                    className="w-full p-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="">-- Selecione da frota ou preencha abaixo --</option>
                    {veiculos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.modelo} ({v.tipo}) • Placa: {v.placa}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Veículo</label>
                  <input
                    type="text"
                    value={entregadorModal.veiculo || ''}
                    onChange={(e) => setEntregadorModal({ ...entregadorModal, veiculo: e.target.value.toUpperCase() })}
                    placeholder="Ex: Moto Honda 160"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Placa</label>
                  <input
                    type="text"
                    value={entregadorModal.placa || ''}
                    onChange={(e) => setEntregadorModal({ ...entregadorModal, placa: e.target.value.toUpperCase() })}
                    placeholder="BRA2E19"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white uppercase font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Capacidade P13</label>
                  <input
                    type="number"
                    min={0}
                    value={entregadorModal.capacidadeP13 ?? ''}
                    onChange={(e) =>
                      setEntregadorModal({
                        ...entregadorModal,
                        capacidadeP13: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    placeholder="Vazio = sem limite"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Capacidade P20L</label>
                  <input
                    type="number"
                    min={0}
                    value={entregadorModal.capacidadeP20l ?? ''}
                    onChange={(e) =>
                      setEntregadorModal({
                        ...entregadorModal,
                        capacidadeP20l: e.target.value === '' ? undefined : Number(e.target.value),
                      })
                    }
                    placeholder="Vazio = sem limite"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEntregadorModal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-white font-black shadow-md flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{salvando ? 'Salvando...' : 'Salvar'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL BAIRRO                                                             */}
      {/* ========================================================================= */}
      {bairroModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in">
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                  {bairroModal.id ? `Editar: ${bairroModal.nome}` : 'Novo Bairro de Entrega'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Taxa de entrega e extensão do bairro no mapa da cidade
                </p>
              </div>
              <button onClick={() => setBairroModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarBairro} className="p-4 sm:p-6 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-4">
              {/* Assistente de busca de bairro por CEP */}
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>Preencher Nome via CEP</span>
                  <span className="text-[10px] text-blue-600 font-normal">Consulta Correios</span>
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={cepBairroBusca}
                    onChange={(e) => setCepBairroBusca(formatarCep(e.target.value))}
                    placeholder="Ex: 01001-000"
                    className="flex-1 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleConsultarCepBairro}
                    disabled={consultandoCepBairro}
                    className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold flex items-center gap-1"
                  >
                    {consultandoCepBairro ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>Buscar</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nome do Bairro *
                </label>
                <input
                  type="text"
                  required
                  value={bairroModal.nome || ''}
                  onChange={(e) => setBairroModal({ ...bairroModal, nome: e.target.value.toUpperCase() })}
                  placeholder="Ex: Jardim das Flores"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Taxa de Entrega (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.50"
                    required
                    value={bairroModal.taxaEntrega ?? ''}
                    onChange={(e) =>
                      setBairroModal({ ...bairroModal, taxaEntrega: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tempo Médio (min)
                  </label>
                  <input
                    type="number"
                    value={bairroModal.tempoMedioMin ?? ''}
                    onChange={(e) =>
                      setBairroModal({ ...bairroModal, tempoMedioMin: parseInt(e.target.value) || 20 })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              </div>
              <MapaExtensaoBairros
                cidade={cidadePadraoEmpresa}
                estado={ufPadraoEmpresa}
                nomeAtual={bairroModal.nome || ''}
                outrosNomes={bairros.filter((bairro) => bairro.id !== bairroModal.id).map((bairro) => bairro.nome)}
              />
              </div>

              <div className="pt-3 mt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBairroModal(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-white font-black shadow-md flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{salvando ? 'Salvando...' : 'Salvar Bairro'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalImportarBairrosAberto && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/70">
              <div>
                <h3 className="font-black text-sm text-slate-900 dark:text-white">Importar bairros</h3>
                <p className="text-[11px] text-slate-500">Escolha a cidade de origem dos bairros</p>
              </div>
              <button
                type="button"
                onClick={() => !importandoBairrosCidade && setModalImportarBairrosAberto(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">UF *</label>
                  <select
                    value={ufImportacao}
                    disabled={carregandoUfsImportacao || importandoBairrosCidade}
                    onChange={(e) => {
                      setUfImportacao(e.target.value);
                      setCidadeImportacao('');
                    }}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  >
                    <option value="">—</option>
                    {ufsImportacao.map((uf) => (
                      <option key={uf.sigla} value={uf.sigla}>
                        {uf.sigla}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Cidade *</label>
                  <select
                    value={cidadeImportacao}
                    disabled={!ufImportacao || carregandoMunicipiosImportacao || importandoBairrosCidade}
                    onChange={(e) => setCidadeImportacao(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                  >
                    <option value="">
                      {carregandoMunicipiosImportacao ? 'Carregando...' : 'Selecione a cidade'}
                    </option>
                    {municipiosImportacao.map((m) => (
                      <option key={m.codigo_ibge || m.nome} value={m.nome}>
                        {m.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Taxa inicial (R$)</label>
                  <input
                    type="number"
                    step="0.50"
                    min="0"
                    value={taxaImportacao}
                    disabled={importandoBairrosCidade}
                    onChange={(e) => setTaxaImportacao(parseFloat(e.target.value) || 0)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Tempo médio (min)</label>
                  <input
                    type="number"
                    min="1"
                    value={tempoImportacao}
                    disabled={importandoBairrosCidade}
                    onChange={(e) => setTempoImportacao(parseInt(e.target.value, 10) || 25)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Bairros já cadastrados nesta empresa serão ignorados. A cidade padrão da empresa continua sendo
                usada só como sugestão inicial.
              </p>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={importandoBairrosCidade}
                  onClick={() => setModalImportarBairrosAberto(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    importandoBairrosCidade ||
                    !ufImportacao ||
                    !cidadeImportacao ||
                    carregandoMunicipiosImportacao
                  }
                  onClick={handleConfirmarImportarBairros}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black shadow-md flex items-center gap-1.5"
                >
                  {importandoBairrosCidade ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>{importandoBairrosCidade ? 'Importando...' : 'Importar'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Extrato de Cashback do Cliente */}
      {clienteExtratoModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/70">
              <div>
                <h3 className="font-black text-sm text-slate-900 dark:text-white">
                  Extrato de Cashback — {clienteExtratoModal.nome}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Saldo Cashback: <strong className="text-emerald-600">{formatarMoeda(clienteExtratoModal.saldoCashback || 0)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setClienteExtratoModal(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {carregandoExtratoCliente ? (
                <div className="py-8 text-center text-slate-500">Carregando histórico...</div>
              ) : (
                <div className="space-y-2">
                  <h4 className="font-black text-slate-800 dark:text-slate-200 uppercase text-[11px]">
                    Histórico de Cashback ({extratoCashback.length})
                  </h4>
                  {extratoCashback.length === 0 ? (
                    <p className="text-slate-400 italic">Nenhum lançamento de cashback para este cliente.</p>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className={TABLE_THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TABLE_TH_CLASS}>Data</th>
                            <th scope="col" className={TABLE_TH_CLASS}>Tipo</th>
                            <th scope="col" className={TABLE_TH_CLASS}>Descrição</th>
                            <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Valor</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {extratoCashback.map((ex) => (
                            <tr key={ex.id} className={TABLE_TR_CLASS}>
                              <td className="py-2 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">{formatarDataHora(ex.criadoEm)}</td>
                              <td className="py-2 px-3 font-bold">
                                <span className={ex.tipo === 'CREDITO' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                                  {ex.tipo}
                                </span>
                              </td>
                              <td className="py-2 px-3">{ex.descricao}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                                {ex.tipo === 'CREDITO' ? '+' : '-'}{formatarMoeda(ex.valor)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Importação ERP */}
      {temImportadorErp && (
        <ModalImportarProdutosErp
          isOpen={modalErpAberto}
          aberto={modalErpAberto}
          onClose={() => setModalErpAberto(false)}
          onFechar={() => setModalErpAberto(false)}
          onImportar={onImportarProdutosErp}
        />
      )}
    </div>
  );
};
