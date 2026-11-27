import React, { useState, useRef, useEffect } from 'react';
import { LocationPickerMap } from './LocationPickerMap';
import { BairroTaxa, Cliente, Colaborador, Entregador, FormaPagamento, Produto, TipoVasilhame, Usuario, Veiculo, ItemEstruturaProduto, TipoItemProduto } from '../types';
import { GestaoVeiculos } from './GestaoVeiculos';
import { GestaoColaboradores } from './GestaoColaboradores';
import { formatarMoeda, imprimirReciboQuitacaoFiado } from '../lib/thermalPrinter';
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
} from 'lucide-react';
import { ModalImportarProdutosErp } from './ModalImportarProdutosErp';
import { ModuloHeader } from './ModuloHeader';
import { MainTab } from './Navbar';
import { TopBarActions } from './TopBarPortal';
import { SegmentedTabs, TabItem } from './SegmentedTabs';
import {
  apenasDigitos,
  consultarCep,
  consultarCnpj,
  consultarDdd,
  formatarCep,
  formatarCpfCnpj,
  formatarTelefone,
  isCepValido, buscarEnderecosPorRua, ViaCepEndereco,
  isCnpj,
  isCpf,
  tipoDocumento,
} from '../services/consultaApi';

interface Props {
  produtos: Produto[];
  clientes: Cliente[];
  entregadores: Entregador[];
  bairros: BairroTaxa[];
  veiculos?: Veiculo[];
  colaboradores?: Colaborador[];
  usuarios?: Usuario[];
  usuarioLogado?: Usuario | null;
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
  onSalvarVeiculo?: (veiculo: Partial<Veiculo>) => Promise<void>;
  onExcluirVeiculo?: (id: string) => Promise<void>;
  onSalvarColaborador?: (colab: Partial<Colaborador>) => Promise<void>;
  onExcluirColaborador?: (id: string) => Promise<void>;
  onImportarProdutosErp?: (produtosImportados: any[]) => Promise<void>;
  onClienteAtualizado?: () => Promise<void> | void;
}

type AbaCadastro = 'PRODUTOS' | 'CLIENTES' | 'ENTREGADORES' | 'VEICULOS' | 'COLABORADORES' | 'BAIRROS';

export const CadastrosHub: React.FC<Props> = ({
  produtos,
  clientes,
  entregadores,
  bairros,
  veiculos = [],
  colaboradores = [],
  usuarios = [],
  usuarioLogado,
  activeTab = 'cadastros',
  setActiveTab = () => {},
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
  onSalvarVeiculo = async () => {},
  onExcluirVeiculo = async () => {},
  onSalvarColaborador = async () => {},
  onExcluirColaborador = async () => {},
  onImportarProdutosErp,
  onClienteAtualizado,
}) => {
  const [abaAtiva, setAbaAtiva] = useState<AbaCadastro>('PRODUTOS');
  const [busca, setBusca] = useState('');
  const [modalErpAberto, setModalErpAberto] = useState(false);

  // Modals state
  const [produtoModal, setProdutoModal] = useState<Partial<Produto> | null>(null);
  const [clienteModal, setClienteModal] = useState<Partial<Cliente> | null>(null);
  const [entregadorModal, setEntregadorModal] = useState<Partial<Entregador> | null>(null);
  const [bairroModal, setBairroModal] = useState<Partial<BairroTaxa> | null>(null);
  const [fiadoModalCliente, setFiadoModalCliente] = useState<Cliente | null>(null);
  const [valorReceberFiado, setValorReceberFiado] = useState('');
  const [formaReceberFiado, setFormaReceberFiado] = useState<FormaPagamento>('DINHEIRO');
  const [imprimirReciboFiado, setImprimirReciboFiado] = useState(true);
  const [recebendoFiado, setRecebendoFiado] = useState(false);

  const handleConfirmarReceberFiado = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fiadoModalCliente) return;
    const valorNum = Number(String(valorReceberFiado).replace(',', '.'));
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      exibirNotificacao('erro', 'Informe um valor maior que zero para receber.');
      return;
    }
    setRecebendoFiado(true);
    try {
      const res = await fetch(`/api/clientes/${fiadoModalCliente.id}/liquidar-fiado`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          valorPago: valorNum,
          formaPagamento: formaReceberFiado,
          usuarioResponsavel: usuarioLogado?.nome || 'Atendente Balcão',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        exibirNotificacao('erro', data.error || 'Erro ao registrar recebimento de fiado.');
        return;
      }
      const snapshotRecibo = {
        clienteNome: fiadoModalCliente.nome,
        telefone: fiadoModalCliente.telefone,
        valorPago: Number(data.valorAbatido),
        formaPagamento: formaReceberFiado,
        saldoAnterior: Number(data.saldoAnterior),
        saldoAtual: Number(data.saldoAtual),
        operador: usuarioLogado?.nome || 'Atendente Balcão',
      };
      exibirNotificacao(
        'sucesso',
        `Recebido ${formatarMoeda(data.valorAbatido)} (${formaReceberFiado.replace('_', ' ')}) de ${fiadoModalCliente.nome}. Saldo restante: ${formatarMoeda(data.saldoAtual)}.`
      );
      setFiadoModalCliente(null);
      setValorReceberFiado('');
      await onClienteAtualizado?.();
      if (imprimirReciboFiado) {
        imprimirReciboQuitacaoFiado(snapshotRecibo);
      }
    } catch (err: any) {
      exibirNotificacao('erro', err?.message || 'Falha de conexão ao receber fiado.');
    } finally {
      setRecebendoFiado(false);
    }
  };

  // Ficha Técnica e Filtro por Tipo de Produto
  const [filtroTipoProduto, setFiltroTipoProduto] = useState<string>('TODOS');
  const [itensEstrutura, setItensEstrutura] = useState<ItemEstruturaProduto[]>([]);
  const [carregandoEstrutura, setCarregandoEstrutura] = useState(false);
  const [novoInsumoId, setNovoInsumoId] = useState('');
  const [novaQtdInsumo, setNovaQtdInsumo] = useState<number>(1);
  const [novaUnidadeInsumo, setNovaUnidadeInsumo] = useState('KG');

  const carregarEstruturaProduto = async (prodId: string) => {
    setCarregandoEstrutura(true);
    try {
      const res = await fetch(`/api/produtos/${prodId}/estrutura`, {
        headers: {
          'Content-Type': 'application/json',
        },
      });
      if (res.ok) {
        const data = await res.json();
        setItensEstrutura(Array.isArray(data) ? data : []);
      } else {
        setItensEstrutura([]);
      }
    } catch {
      setItensEstrutura([]);
    } finally {
      setCarregandoEstrutura(false);
    }
  };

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
      const estadoStr = clienteModal?.estado || 'SP';
      const cidadeStr = clienteModal?.cidade || 'São Paulo';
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
  const [notificacao, setNotificacao] = useState<{ tipo: 'sucesso' | 'erro' | 'aviso'; texto: string } | null>(null);
  const [infoDdd, setInfoDdd] = useState<string | null>(null);

  const exibirNotificacao = (tipo: 'sucesso' | 'erro' | 'aviso', texto: string) => {
    setNotificacao({ tipo, texto });
    setTimeout(() => setNotificacao(null), 5000);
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

  const handleSalvarProduto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!produtoModal?.nome) return;
    try {
      setSalvando(true);
      const prodSalvo = await onSalvarProduto(produtoModal);
      const targetId = produtoModal.id || (prodSalvo as Produto | undefined)?.id;

      // Se for produto final e houver itens de estrutura definidos, salvar a receita
      if (targetId && produtoModal.tipoItem === 'PRODUTO_FINAL') {
        const resEst = await fetch(`/api/produtos/${targetId}/estrutura`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ itens: itensEstrutura }),
        });
        if (!resEst.ok) {
          throw new Error('Produto salvo, mas houve erro ao gravar a Ficha Técnica.');
        }
      }

      setProdutoModal(null);
      setItensEstrutura([]);
      exibirNotificacao('sucesso', 'Produto e Ficha Técnica salvos com sucesso!');
    } catch (e: any) {
      exibirNotificacao('erro', e.message || 'Erro ao salvar produto');
    } finally {
      setSalvando(false);
    }
  };

  // --------------------------------------------------------------------------
  // HANDLERS CLIENTES
  // --------------------------------------------------------------------------
  const handleSalvarCliente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteModal?.nome || !clienteModal?.telefone) return;
    try {
      setSalvando(true);
      await onSalvarCliente(clienteModal);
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

  // --------------------------------------------------------------------------
  // FILTERED DATA
  // --------------------------------------------------------------------------
  const produtosFiltrados = produtos.filter((p) => {
    if (filtroTipoProduto === 'PRODUTO_FINAL' && p.tipoItem !== 'PRODUTO_FINAL') return false;
    if (filtroTipoProduto === 'INSUMO' && p.tipoItem !== 'INSUMO_MATERIA_PRIMA') return false;
    if (filtroTipoProduto === 'REVENDA' && p.tipoItem !== 'REVENDA' && p.tipoItem !== undefined) return false;

    return (
      p.nome.toLowerCase().includes(busca.toLowerCase()) ||
      p.marca.toLowerCase().includes(busca.toLowerCase()) ||
      p.codigo.toLowerCase().includes(busca.toLowerCase())
    );
  });

  const clientesFiltrados = clientes.filter(
    (c) =>
      c.nome.toLowerCase().includes(busca.toLowerCase()) ||
      c.telefone.includes(busca) ||
      c.endereco.toLowerCase().includes(busca.toLowerCase()) ||
      c.bairroNome.toLowerCase().includes(busca.toLowerCase())
  );

  const entregadoresFiltrados = entregadores.filter(
    (e) =>
      e.nome.toLowerCase().includes(busca.toLowerCase()) ||
      e.veiculo.toLowerCase().includes(busca.toLowerCase()) ||
      e.placa.toLowerCase().includes(busca.toLowerCase())
  );

  const bairrosFiltrados = bairros.filter((b) => b.nome.toLowerCase().includes(busca.toLowerCase()));

  const tabsCadastros: TabItem<AbaCadastro>[] = [
    { id: 'PRODUTOS', label: 'Produtos & Estoque', badge: produtos.length, icon: Package },
    { id: 'CLIENTES', label: 'Clientes & Fiados', badge: clientes.length, icon: Users },
    { id: 'ENTREGADORES', label: 'Entregadores', badge: entregadores.length, icon: Truck },
    { id: 'COLABORADORES', label: 'Equipe / Colaboradores', badge: colaboradores.length, icon: UserCheck },
    { id: 'VEICULOS', label: 'Frota de Veículos', badge: veiculos.length, icon: Car },
    { id: 'BAIRROS', label: 'Bairros & Taxas', badge: bairros.length, icon: MapPin },
  ];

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
                : abaAtiva === 'ENTREGADORES'
                ? 'Buscar entregador, placa...'
                : abaAtiva === 'COLABORADORES'
                ? 'Buscar colaborador, CPF, cargo...'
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
        {abaAtiva === 'PRODUTOS' && (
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
            onClick={() => {
              setProdutoModal({
                nome: '',
                marca: '',
                tipoItem: 'PRODUTO_FINAL',
                categoria: 'SALGADOS',
                tipoVasilhame: 'NENHUM',
                unidadeMedida: 'CENTO',
                precoRecarga: 95.0,
                precoCompleto: 95.0,
                precoCusto: 38.0,
                estoqueCheio: 10,
                estoqueVazio: 0,
                estoqueMinimo: 5,
                permiteVendaCasco: false,
                maisUtilizado: false,
              });
              setItensEstrutura([]);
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
                bairroId: bairros[0]?.id || 'b1',
                saldoDevedor: 0,
                vasilhamesPendentes: { P13: 0, P20L: 0 },
              })
            }
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Cliente</span>
          </button>
        )}

        {abaAtiva === 'ENTREGADORES' && (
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
        )}
      </TopBarActions>

      {/* Sub-Navegação Oficial em Pílulas (SegmentedTabs) */}
      <div className="flex items-center justify-between gap-3 overflow-x-auto pb-1">
        <SegmentedTabs
          tabs={tabsCadastros}
          activeTab={abaAtiva}
          onChange={(tab) => {
            setAbaAtiva(tab);
            setBusca('');
          }}
        />
      </div>

      {/* Guia de Configuração Rápida (Ordem Recomendada para Novos Usuários) */}
      <div className="p-3 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-blue-950 border border-slate-800 text-white shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div>
              <h4 className="text-xs font-black tracking-tight text-white">
                Guia de Configuração Rápida (Ordem Recomendada)
              </h4>
              <p className="text-[10px] text-slate-400">
                Siga os passos abaixo para estruturar a operação antes da primeira venda
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">
            {[bairros.length > 0, veiculos.length > 0, entregadores.length > 0, produtos.length > 0, clientes.length > 0].filter(Boolean).length} de 5 concluídos
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
          {[
            { aba: 'BAIRROS' as AbaCadastro, titulo: '1. Bairros & Taxas', qtd: bairros.length },
            { aba: 'VEICULOS' as AbaCadastro, titulo: '2. Frota de Veículos', qtd: veiculos.length },
            { aba: 'ENTREGADORES' as AbaCadastro, titulo: '3. Entregadores', qtd: entregadores.length },
            { aba: 'PRODUTOS' as AbaCadastro, titulo: '4. Produtos & Preços', qtd: produtos.length },
            { aba: 'CLIENTES' as AbaCadastro, titulo: '5. Clientes', qtd: clientes.length },
          ].map((passo) => {
            const pronto = passo.qtd > 0;
            const ativa = abaAtiva === passo.aba;
            return (
              <button
                key={passo.aba}
                type="button"
                onClick={() => {
                  setAbaAtiva(passo.aba);
                  setBusca('');
                }}
                className={`p-2 rounded-xl border text-left transition-all flex flex-col justify-between gap-1 cursor-pointer ${
                  ativa
                    ? 'bg-blue-600/30 border-blue-400 ring-1 ring-blue-400/50'
                    : pronto
                    ? 'bg-emerald-950/30 border-emerald-700/50 hover:bg-emerald-950/50'
                    : 'bg-amber-950/30 border-amber-600/50 hover:bg-amber-950/50'
                }`}
              >
                <span className="font-bold text-white truncate">{passo.titulo}</span>
                <span
                  className={`text-[10px] font-extrabold flex items-center gap-1 ${
                    pronto ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {pronto ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>Pronto ({passo.qtd})</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>Pendente</span>
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {notificacao && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 animate-fade-in ${
            notificacao.tipo === 'sucesso'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : notificacao.tipo === 'aviso'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {notificacao.tipo === 'sucesso' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : notificacao.tipo === 'aviso' ? (
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
          )}
          <span>{notificacao.texto}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABA 1: PRODUTOS & ESTOQUE                                                */}
      {/* ========================================================================= */}
      {abaAtiva === 'PRODUTOS' && (
        <div className="space-y-3">
          {/* Barra de Filtros por Tipo de Item */}
          <div className="flex flex-wrap items-center gap-2 p-2 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800">
            <button
              onClick={() => setFiltroTipoProduto('TODOS')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                filtroTipoProduto === 'TODOS'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-white'
              }`}
            >
              Todos ({produtos.length})
            </button>
            <button
              onClick={() => setFiltroTipoProduto('PRODUTO_FINAL')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                filtroTipoProduto === 'PRODUTO_FINAL'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-white/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-white'
              }`}
            >
              <ChefHat className="w-3.5 h-3.5" />
              <span>🥟 Produtos Finais / Salgados ({produtos.filter((p) => p.tipoItem === 'PRODUTO_FINAL').length})</span>
            </button>
            <button
              onClick={() => setFiltroTipoProduto('INSUMO')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                filtroTipoProduto === 'INSUMO'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-white/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-white'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" />
              <span>🌾 Insumos & Matérias-Primas ({produtos.filter((p) => p.tipoItem === 'INSUMO_MATERIA_PRIMA').length})</span>
            </button>
            <button
              onClick={() => setFiltroTipoProduto('REVENDA')}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                filtroTipoProduto === 'REVENDA'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-white/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-white'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>🛒 Revenda Direta ({produtos.filter((p) => p.tipoItem === 'REVENDA' || !p.tipoItem).length})</span>
            </button>
          </div>

          {produtosFiltrados.length === 0 ? (
            <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
              <Package className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <p className="text-base font-bold text-slate-700 dark:text-slate-200">Nenhum produto encontrado</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Ajuste os filtros de pesquisa ou cadastre um novo produto.</p>
            </div>
          ) : (
            <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                      <th className="py-2 px-3 text-center w-10">★</th>
                      <th className="py-2 px-3">Cód / Tipo</th>
                      <th className="py-2 px-3">Produto & Marca</th>
                      <th className="py-2 px-3">Unidade / Casco</th>
                      <th className="py-2 px-3 text-center">Saldo</th>
                      <th className="py-2 px-3 text-right">Preço Venda</th>
                      <th className="py-2 px-3 text-right">Custo / Completo</th>
                      <th className="py-2 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                    {produtosFiltrados.map((prod) => (
                      <tr
                        key={prod.id}
                        className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors group"
                      >
                        <td className="py-1.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleMaisUtilizado(prod)}
                            className={`p-1 rounded-md transition-colors ${
                              prod.maisUtilizado
                                ? 'text-amber-500 hover:text-amber-600'
                                : 'text-slate-300 dark:text-slate-600 hover:text-amber-400'
                            }`}
                            title={prod.maisUtilizado ? 'Item Mais Utilizado (Clique para desmarcar)' : 'Marcar como Mais Utilizado'}
                          >
                            <Star className={`w-3.5 h-3.5 ${prod.maisUtilizado ? 'fill-amber-400' : ''}`} />
                          </button>
                        </td>
                        <td className="py-1.5 px-3">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold w-fit">
                              {prod.codigo}
                            </span>
                            <span
                              className={`text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded w-fit ${
                                prod.tipoItem === 'PRODUTO_FINAL'
                                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                  : prod.tipoItem === 'INSUMO_MATERIA_PRIMA'
                                  ? 'bg-blue-100 text-blue-900 border border-blue-300'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {prod.tipoItem === 'PRODUTO_FINAL'
                                ? '🥟 Final'
                                : prod.tipoItem === 'INSUMO_MATERIA_PRIMA'
                                ? '🌾 Insumo'
                                : '🛒 Revenda'}
                            </span>
                          </div>
                        </td>
                        <td className="py-1.5 px-3">
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white text-xs block">
                              {prod.nome}
                            </span>
                            {prod.marca && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-bold text-[10px]">
                                {prod.marca}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-1.5 px-3">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-slate-700 dark:text-slate-300 font-semibold">{prod.unidadeMedida}</span>
                            {prod.tipoVasilhame && prod.tipoVasilhame !== 'NENHUM' && (
                              <span className="text-[10px] text-slate-400">Casco: {prod.tipoVasilhame}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-1.5 px-3 text-center">
                          <span className="inline-block px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-black text-xs">
                            {prod.estoqueCheio ?? 0}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          <span className="font-black text-emerald-600 dark:text-emerald-400 text-xs">
                            {formatarMoeda(prod.precoRecarga)}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          {prod.precoCusto ? (
                            <span className="font-bold text-slate-600 dark:text-slate-400 text-xs">
                              Custo: {formatarMoeda(prod.precoCusto)}
                            </span>
                          ) : prod.permiteVendaCasco ? (
                            <span className="font-black text-blue-600 dark:text-blue-400 text-xs">
                              {formatarMoeda(prod.precoCompleto)}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[11px]">—</span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {prod.tipoItem === 'PRODUTO_FINAL' && (
                              <button
                                onClick={() => {
                                  setProdutoModal({ ...prod, tipoItem: 'PRODUTO_FINAL' });
                                  if (prod.id) carregarEstruturaProduto(prod.id);
                                }}
                                title="Editar Receita / Ficha Técnica"
                                className="px-2 py-1 rounded-lg text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors text-[10px] font-bold flex items-center gap-1"
                              >
                                <ChefHat className="w-3 h-3" />
                                <span>Receita</span>
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setProdutoModal({ ...prod, tipoItem: prod.tipoItem || 'REVENDA' });
                                if (prod.id) carregarEstruturaProduto(prod.id);
                              }}
                              title="Editar produto"
                              className="p-1 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                if (confirm(`Excluir produto "${prod.nome}"?`)) onExcluirProduto(prod.id);
                              }}
                            title="Excluir produto"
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
          </div>
        )}
      </div>
    )}

      {/* ========================================================================= */}
      {/* ABA 2: CLIENTES & FIADOS                                                 */}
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
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                    <th className="py-2 px-3">Cliente / Razão</th>
                    <th className="py-2 px-3">Telefone / WhatsApp</th>
                    <th className="py-2 px-3">Endereço & Bairro</th>
                    <th className="py-2 px-3 text-center">Cascos Pendentes</th>
                    <th className="py-2 px-3 text-right">Saldo Devedor (Fiado)</th>
                    <th className="py-2 px-3 text-center">Pedidos</th>
                    <th className="py-2 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                  {clientesFiltrados.map((cli) => (
                    <tr
                      key={cli.id}
                      className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors group"
                    >
                      <td className="py-1.5 px-3">
                        <div>
                          <span className="font-bold text-slate-900 dark:text-white text-xs block">
                            {cli.nome}
                          </span>
                          {cli.cpfCnpj && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-mono text-[10px]">
                              {cli.cpfCnpj}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-1.5 px-3">
                        <span className="text-blue-600 dark:text-blue-400 font-bold flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span>{cli.telefone}</span>
                        </span>
                      </td>
                      <td className="py-1.5 px-3 max-w-xs">
                        <div>
                          <span className="text-slate-800 dark:text-slate-200 block truncate">
                            {cli.endereco}, {cli.numero}
                            {cli.complemento ? ` (${cli.complemento})` : ''}
                          </span>
                          <span className="text-[10px] text-slate-400 block font-semibold">
                            {cli.bairroNome}
                            {cli.cidade ? ` • ${cli.cidade}/${cli.estado || 'SP'}` : ''}
                            {cli.referencia ? ` (Ref: ${cli.referencia})` : ''}
                          </span>
                        </div>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 font-bold text-[11px]">
                          <span>P13: {cli.vasilhamesPendentes?.P13 || 0}</span>
                          <span className="text-amber-400">•</span>
                          <span>P20L: {cli.vasilhamesPendentes?.P20L || 0}</span>
                        </div>
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {(cli.saldoDevedor || 0) > 0 ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="inline-block px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-black text-xs">
                              {formatarMoeda(cli.saldoDevedor || 0)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setFiadoModalCliente(cli);
                                setValorReceberFiado(Number(cli.saldoDevedor || 0).toFixed(2));
                              }}
                              title="Receber pagamento de fiado"
                              className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-colors shadow-2xs cursor-pointer"
                            >
                              Receber
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400 font-medium text-xs">R$ 0,00</span>
                        )}
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold text-xs">
                          {cli.totalPedidos || 0}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => {
                              setStatusCnpjInfo(null);
                              setClienteModal({ ...cli });
                            }}
                            title="Editar cliente"
                            className="p-1 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Excluir cliente "${cli.nome}"?`)) onExcluirCliente(cli.id);
                            }}
                            title="Excluir cliente"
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
          </div>
        )
      )}

      {/* ========================================================================= */}
      {/* ABA 3: ENTREGADORES & FROTA                                              */}
      {/* ========================================================================= */}
      {abaAtiva === 'ENTREGADORES' && (
        entregadoresFiltrados.length === 0 ? (
          <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
            <Truck className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="text-base font-bold text-slate-700 dark:text-slate-200">Nenhum entregador encontrado</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Ajuste os filtros ou cadastre um novo entregador.</p>
          </div>
        ) : (
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                    <th className="py-2 px-3">Entregador</th>
                    <th className="py-2 px-3">Telefone</th>
                    <th className="py-2 px-3">Status Operacional</th>
                    <th className="py-2 px-3">Veículo & Placa</th>
                    <th className="py-2 px-3 text-center">Entregas Hoje</th>
                    <th className="py-2 px-3 text-center">Bateria / Conexão</th>
                    <th className="py-2 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                  {entregadoresFiltrados.map((ent) => (
                    <tr
                      key={ent.id}
                      className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors group"
                    >
                      <td className="py-1.5 px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold shrink-0">
                            <Truck className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white text-xs block">
                              {ent.nome}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-1.5 px-3">
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">{ent.telefone}</span>
                      </td>
                      <td className="py-1.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black border ${
                            ent.status === 'EM_ROTA'
                              ? 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {ent.status === 'EM_ROTA' ? 'EM ROTA' : 'DISPONÍVEL'}
                        </span>
                      </td>
                      <td className="py-1.5 px-3">
                        <span className="text-slate-800 dark:text-slate-200 font-bold block">
                          {ent.veiculo}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">{ent.placa}</span>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/40 text-blue-700 dark:text-blue-300 font-black text-xs">
                          {ent.totalEntregasHoje || 0} finalizadas
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 text-xs">
                          <Battery className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{ent.bateriaNivel || 100}%</span>
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setEntregadorModal({ ...ent })}
                            title="Editar entregador"
                            className="p-1 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Excluir colaborador "${ent.nome}"?`)) onExcluirEntregador(ent.id);
                            }}
                            title="Excluir entregador"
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
          </div>
        )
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
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                    <th className="py-2 px-3">Bairro Atendido</th>
                    <th className="py-2 px-3 text-center">Tempo Médio</th>
                    <th className="py-2 px-3 text-center">Status</th>
                    <th className="py-2 px-3 text-right">Taxa de Entrega</th>
                    <th className="py-2 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                  {bairrosFiltrados.map((b) => (
                    <tr
                      key={b.id}
                      className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40 transition-colors group"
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
                            onClick={() => {
                              if (confirm(`Excluir bairro "${b.nome}"?`)) onExcluirBairro(b.id);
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
      {/* ABA: EQUIPE / COLABORADORES                                              */}
      {/* ========================================================================= */}
      {abaAtiva === 'COLABORADORES' && (
        <GestaoColaboradores
          colaboradores={colaboradores}
          usuarios={usuarios}
          buscaExterno={busca}
          onSaveColaborador={onSalvarColaborador}
          onDeleteColaborador={onExcluirColaborador}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL PRODUTO                                                            */}
      {/* ========================================================================= */}
      {produtoModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in">
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                {produtoModal.id ? `Editar: ${produtoModal.nome}` : 'Cadastrar Novo Produto'}
              </h3>
              <button onClick={() => setProdutoModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarProduto} className="p-4 sm:p-6 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-2 gap-3">
                {/* Tipo de Item / Finalidade */}
                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Item / Finalidade *
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setProdutoModal({ ...produtoModal, tipoItem: 'PRODUTO_FINAL', unidadeMedida: produtoModal.unidadeMedida || 'CENTO' })}
                      className={`p-2 rounded-xl border text-center text-xs font-bold transition-all ${
                        produtoModal.tipoItem === 'PRODUTO_FINAL'
                          ? 'bg-amber-100 border-amber-500 text-amber-950 ring-2 ring-amber-400/40'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      🥟 Produto Final / Salgado
                    </button>
                    <button
                      type="button"
                      onClick={() => setProdutoModal({ ...produtoModal, tipoItem: 'INSUMO_MATERIA_PRIMA', unidadeMedida: produtoModal.unidadeMedida || 'KG' })}
                      className={`p-2 rounded-xl border text-center text-xs font-bold transition-all ${
                        produtoModal.tipoItem === 'INSUMO_MATERIA_PRIMA'
                          ? 'bg-amber-100 border-amber-500 text-amber-950 ring-2 ring-amber-400/40'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      🌾 Insumo / Matéria-Prima
                    </button>
                    <button
                      type="button"
                      onClick={() => setProdutoModal({ ...produtoModal, tipoItem: 'REVENDA' })}
                      className={`p-2 rounded-xl border text-center text-xs font-bold transition-all ${
                        produtoModal.tipoItem === 'REVENDA' || !produtoModal.tipoItem
                          ? 'bg-amber-100 border-amber-500 text-amber-950 ring-2 ring-amber-400/40'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      🛒 Revenda Direta
                    </button>
                  </div>
                </div>

                <div className="col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nome do Produto / Insumo *
                  </label>
                  <input
                    type="text"
                    required
                    value={produtoModal.nome || ''}
                    onChange={(e) => setProdutoModal({ ...produtoModal, nome: e.target.value.toUpperCase() })}
                    placeholder={
                      produtoModal.tipoItem === 'PRODUTO_FINAL'
                        ? 'Ex: Coxinha de Frango com Catupiry (Cento)'
                        : produtoModal.tipoItem === 'INSUMO_MATERIA_PRIMA'
                        ? 'Ex: Farinha de Trigo Especial 1kg'
                        : 'Ex: Gás de Cozinha P13'
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Marca / Fornecedor</label>
                  <input
                    type="text"
                    value={produtoModal.marca || ''}
                    onChange={(e) => setProdutoModal({ ...produtoModal, marca: e.target.value })}
                    placeholder="Ex: Dona Benta, Sadia, Ultragaz"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Unidade de Medida
                  </label>
                  <select
                    value={produtoModal.unidadeMedida || (produtoModal.tipoItem === 'PRODUTO_FINAL' ? 'CENTO' : 'UN')}
                    onChange={(e) => setProdutoModal({ ...produtoModal, unidadeMedida: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="CENTO">CENTO (100 un)</option>
                    <option value="UN">UN (Unidade)</option>
                    <option value="KG">KG (Quilo)</option>
                    <option value="G">G (Grama)</option>
                    <option value="L">L (Litro)</option>
                    <option value="ML">ML (Mililitro)</option>
                    <option value="PACOTE">PACOTE</option>
                    <option value="CX">CX (Caixa)</option>
                    <option value="GL">GL (Galão)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Categoria *
                  </label>
                  <select
                    value={produtoModal.categoria || 'CONVENIENCIA'}
                    onChange={(e) => setProdutoModal({ ...produtoModal, categoria: e.target.value as any })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="GAS">🔥 Gás GLP</option>
                    <option value="AGUA">💧 Água Mineral</option>
                    <option value="BEBIDAS">🍺 Bebidas</option>
                    <option value="CONVENIENCIA">🛒 Conveniência</option>
                    <option value="SALGADOS">🥟 Salgados</option>
                    <option value="ALIMENTOS">🍽️ Alimentos</option>
                    <option value="INSUMOS">🌾 Insumos</option>
                    <option value="OUTROS">📦 Outros</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Vasilhame / Casco Retornável
                  </label>
                  <select
                    value={produtoModal.tipoVasilhame || 'NENHUM'}
                    onChange={(e) => {
                      const novoVasilhame = e.target.value as TipoVasilhame;
                      const usaCasco = novoVasilhame !== 'NENHUM';
                      setProdutoModal({
                        ...produtoModal,
                        tipoVasilhame: novoVasilhame,
                        permiteVendaCasco: usaCasco ? true : Boolean(produtoModal.permiteVendaCasco),
                      });
                    }}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="NENHUM">Nenhum (Sem casco retornável)</option>
                    <option value="P13">Botijão P13 (GLP 13kg)</option>
                    <option value="P20L">Galão 20L (Água Mineral)</option>
                    <option value="P45">Cilindro P45 (GLP 45kg)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Preço de Venda / Recarga (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={produtoModal.precoRecarga ?? ''}
                    onChange={(e) =>
                      setProdutoModal({ ...produtoModal, precoRecarga: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Custo Unitário Estimado (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={produtoModal.precoCusto ?? ''}
                    onChange={(e) =>
                      setProdutoModal({ ...produtoModal, precoCusto: parseFloat(e.target.value) || 0 })
                    }
                    placeholder="Ex: 35.00"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                  />
                </div>

                <div className="col-span-2 flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="permiteVendaCascoCheck"
                    checked={Boolean(produtoModal.permiteVendaCasco)}
                    onChange={(e) => setProdutoModal({ ...produtoModal, permiteVendaCasco: e.target.checked })}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <label htmlFor="permiteVendaCascoCheck" className="font-bold text-slate-700 dark:text-slate-300">
                    Permite venda completa com casco/vasilhame (Líquido + Casco)
                  </label>
                </div>

                {((produtoModal.tipoVasilhame && produtoModal.tipoVasilhame !== 'NENHUM') || produtoModal.permiteVendaCasco) && (
                  <>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Preço Completo com Casco (R$)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={produtoModal.precoCompleto ?? ''}
                        onChange={(e) =>
                          setProdutoModal({ ...produtoModal, precoCompleto: parseFloat(e.target.value) || 0 })
                        }
                        placeholder="Ex: 280.00"
                        className="w-full p-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Estoque de Cascos Vazios
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={produtoModal.estoqueVazio ?? 0}
                        onChange={(e) =>
                          setProdutoModal({ ...produtoModal, estoqueVazio: parseInt(e.target.value) || 0 })
                        }
                        className="w-full p-2.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-slate-800 text-slate-900 dark:text-white font-bold"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Estoque Atual (Cheio)
                  </label>
                  <input
                    type="number"
                    value={produtoModal.estoqueCheio ?? ''}
                    onChange={(e) =>
                      setProdutoModal({ ...produtoModal, estoqueCheio: parseInt(e.target.value) || 0 })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Estoque Mínimo (Alerta)
                  </label>
                  <input
                    type="number"
                    value={produtoModal.estoqueMinimo ?? 5}
                    onChange={(e) =>
                      setProdutoModal({ ...produtoModal, estoqueMinimo: parseInt(e.target.value) || 5 })
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Se for Produto Final: Seção de Ficha Técnica / Receita */}
              {produtoModal.tipoItem === 'PRODUTO_FINAL' && (
                <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl border border-amber-200 dark:border-amber-800/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200 font-extrabold text-xs">
                      <ChefHat className="w-4 h-4 text-amber-600" />
                      <span>Ficha Técnica & Receita (Estrutura do Produto)</span>
                    </div>
                    {carregandoEstrutura && (
                      <span className="text-[10px] text-amber-600 animate-pulse">Carregando insumos...</span>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Defina quais matérias-primas e quantidades são necessárias para produzir 1 {produtoModal.unidadeMedida || 'CENTO'} deste produto.
                  </p>

                  {/* Lista de Insumos da Receita */}
                  {itensEstrutura.length > 0 ? (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {itensEstrutura.map((item, index) => (
                        <div
                          key={item.id || index}
                          className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-800 border border-amber-200/80 dark:border-slate-700 text-xs"
                        >
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {item.insumoNome || produtos.find((p) => p.id === item.insumoId)?.nome || 'Insumo'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-amber-700 dark:text-amber-300">
                              {item.quantidadeNecessaria} {item.unidadeMedida}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setItensEstrutura(itensEstrutura.filter((_, idx) => idx !== index));
                              }}
                              className="text-rose-500 hover:text-rose-700 p-1"
                              title="Remover insumo da receita"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-2 text-slate-400 italic text-[11px]">
                      Nenhum insumo adicionado a esta receita ainda.
                    </div>
                  )}

                  {/* Adicionar Novo Insumo à Receita */}
                  <div className="pt-2 border-t border-amber-200/60 dark:border-amber-800/60 flex flex-wrap items-center gap-2">
                    <select
                      value={novoInsumoId}
                      onChange={(e) => setNovoInsumoId(e.target.value)}
                      className="flex-1 min-w-[130px] p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                    >
                      <option value="">Selecione o Insumo...</option>
                      {produtos
                        .filter((p) => p.id !== produtoModal.id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome} ({p.unidadeMedida})
                          </option>
                        ))}
                    </select>

                    <input
                      type="number"
                      step="any"
                      min="0.001"
                      placeholder="Qtd"
                      value={novaQtdInsumo}
                      onChange={(e) => setNovaQtdInsumo(Number(e.target.value))}
                      className="w-16 p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold"
                    />

                    <select
                      value={novaUnidadeInsumo}
                      onChange={(e) => setNovaUnidadeInsumo(e.target.value)}
                      className="w-16 p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                    >
                      <option value="KG">KG</option>
                      <option value="G">G</option>
                      <option value="L">L</option>
                      <option value="ML">ML</option>
                      <option value="UN">UN</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        if (!novoInsumoId) return alert('Selecione um insumo para adicionar.');
                        if (novaQtdInsumo <= 0) return alert('Informe uma quantidade válida.');
                        const prodInsumo = produtos.find((p) => p.id === novoInsumoId);
                        const novoItem: ItemEstruturaProduto = {
                          id: `est_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
                          produtoPaiId: produtoModal.id || '',
                          insumoId: novoInsumoId,
                          insumoNome: prodInsumo?.nome || 'Insumo',
                          quantidadeNecessaria: novaQtdInsumo,
                          unidadeMedida: novaUnidadeInsumo,
                          custoEstimado: prodInsumo?.precoCusto ? prodInsumo.precoCusto * novaQtdInsumo : undefined,
                        };
                        setItensEstrutura([...itensEstrutura, novoItem]);
                        setNovoInsumoId('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Adicionar</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="maisUtilizadoCheck"
                  checked={Boolean(produtoModal.maisUtilizado)}
                  onChange={(e) => setProdutoModal({ ...produtoModal, maisUtilizado: e.target.checked })}
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <label htmlFor="maisUtilizadoCheck" className="font-bold text-slate-700 dark:text-slate-300">
                  Fixar nos Mais Utilizados do Catálogo ⭐
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProdutoModal(null)}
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
                  <span>{salvando ? 'Salvando...' : 'Salvar Produto'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL CLIENTE                                                            */}
      {/* ========================================================================= */}
      {clienteModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-fade-in">
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl flex flex-col">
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

            <form onSubmit={handleSalvarCliente} className="p-5 flex flex-col gap-4 text-xs">
              <div className="flex flex-col md:flex-row gap-5">
                
                {/* ESQUERDA: DADOS E ENDEREÇO (2/3) */}
                <div className="w-full md:w-[60%] space-y-4">
                  
                  {/* Bloco 1: Identificação */}
                  <div className="p-3.5 rounded-2xl bg-gradient-to-r from-blue-50/90 to-indigo-50/60 dark:from-blue-950/40 dark:to-indigo-950/30 border border-blue-100 dark:border-blue-900/50 shadow-xs">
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
                  <div className="space-y-3">
                    <div className="grid grid-cols-12 gap-2">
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
                            value={clienteModal.cidade || 'São Paulo'}
                            onChange={(e) => setClienteModal({ ...clienteModal, cidade: e.target.value.toUpperCase() })}
                            className="w-full px-2 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-medium min-w-0"
                          />
                          <input
                            type="text"
                            maxLength={2}
                            value={clienteModal.estado || 'SP'}
                            onChange={(e) => setClienteModal({ ...clienteModal, estado: e.target.value.toUpperCase() })}
                            className="w-10 px-1 py-2.5 text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white uppercase font-bold shrink-0"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-12 sm:col-span-5">
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Complemento</label>
                        <input
                          type="text"
                          value={clienteModal.complemento || ''}
                          onChange={(e) => setClienteModal({ ...clienteModal, complemento: e.target.value.toUpperCase() })}
                          placeholder="APTO 42"
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="col-span-12 sm:col-span-7">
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
                  </div>

                </div>
                
                {/* DIREITA: MAPA E AVISOS (1/3) */}
                <div className="w-full md:w-[40%] flex flex-col gap-3">
                  
                  {/* Alertas CNPJ */}
                  {clienteModal.cpfCnpj && isCnpj(clienteModal.cpfCnpj) && (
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
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col">
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                {entregadorModal.id ? `Editar: ${entregadorModal.nome}` : 'Novo Colaborador / Entregador'}
              </h3>
              <button onClick={() => setEntregadorModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarEntregador} className="p-4 sm:p-6 space-y-4 text-xs">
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

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Telefone</label>
                <input
                  type="text"
                  value={entregadorModal.telefone || ''}
                  onChange={(e) => setEntregadorModal({ ...entregadorModal, telefone: e.target.value })}
                  placeholder="(11) 98888-1111"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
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
          <div className="bg-[#eaecf0] dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col">
            <div className="bg-slate-50 dark:bg-slate-800/80 p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white">
                  {bairroModal.id ? `Editar: ${bairroModal.nome}` : 'Novo Bairro de Entrega'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Defina o raio de atendimento e taxa de frete
                </p>
              </div>
              <button onClick={() => setBairroModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSalvarBairro} className="p-4 sm:p-6 space-y-4 text-xs">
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

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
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

      {/* Modal: Receber Fiado do Cliente */}
      {fiadoModalCliente && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-emerald-50/70 dark:bg-emerald-950/30">
              <div className="flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                  Receber Fiado — {fiadoModalCliente.nome}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFiadoModalCliente(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmarReceberFiado} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between">
                <span className="font-bold text-rose-800 dark:text-rose-300">Saldo Devedor Atual</span>
                <span className="text-base font-black text-rose-600 dark:text-rose-400">
                  {formatarMoeda(fiadoModalCliente.saldoDevedor || 0)}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">
                    Valor Recebido (R$) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setValorReceberFiado(Number(fiadoModalCliente.saldoDevedor || 0).toFixed(2))}
                    className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Quitar Total
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={fiadoModalCliente.saldoDevedor || undefined}
                  required
                  value={valorReceberFiado}
                  onChange={(e) => setValorReceberFiado(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-black text-base"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Forma de Pagamento Recebida:
                </label>
                <select
                  value={formaReceberFiado}
                  onChange={(e) => setFormaReceberFiado(e.target.value as FormaPagamento)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-xs"
                >
                  <option value="DINHEIRO">Dinheiro (Gaveta / Balcão)</option>
                  <option value="PIX">PIX Instantâneo</option>
                  <option value="CARTAO_DEBITO">Cartão de Débito</option>
                  <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={imprimirReciboFiado}
                  onChange={(e) => setImprimirReciboFiado(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>🖨️ Imprimir comprovante térmico de quitação</span>
              </label>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFiadoModalCliente(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={recebendoFiado}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  <span>{recebendoFiado ? 'Registrando...' : 'Confirmar Recebimento'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Importação ERP */}
      <ModalImportarProdutosErp
        isOpen={modalErpAberto}
        aberto={modalErpAberto}
        onClose={() => setModalErpAberto(false)}
        onFechar={() => setModalErpAberto(false)}
        onImportar={onImportarProdutosErp}
      />
    </div>
  );
};
