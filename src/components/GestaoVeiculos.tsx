import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Veiculo,
  TipoVeiculo,
  StatusVeiculo,
  FrotaAbastecimento,
  FrotaManutencao,
} from '../types';
import { consultarFipeMarcas, MarcaFipe } from '../services/consultaApi';
import { ExcelFilterBadgeBar, ExcelTh } from './ExcelColumnFilter';
import { DataTableFooter, RowActionMenu, TABLE_TD_CLASS, TABLE_TH_CLASS, TABLE_THEAD_CLASS, TABLE_TR_CLASS, TableEmptyRow } from './DataTable';
import { useExcelGrid } from '../lib/excelGrid';
import { formatarDataHora, formatarMoeda } from '../lib/thermalPrinter';
import {
  Car,
  Bike,
  Truck,
  Plus,
  Edit2,
  Trash2,
  Wrench,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Filter,
  X,
  Sparkles,
  Upload,
  Loader2,
  Fuel,
  ShieldAlert,
  Lock,
} from 'lucide-react';

import { TopBarActions, TopBarTabs } from './TopBarPortal';
import { useFeedback } from './FeedbackSystem';
import { SegmentedTabs } from './SegmentedTabs';

interface Props {
  veiculos: Veiculo[];
  buscaExterno?: string;
  onSaveVeiculo: (veiculo: Partial<Veiculo>) => Promise<void>;
  onDeleteVeiculo: (id: string) => Promise<void>;
}

type AbaFrota = 'VEICULOS' | 'ABASTECIMENTOS' | 'MANUTENCOES';

function intervaloRevisaoKm(tipo: TipoVeiculo): number {
  return tipo === 'MOTO' || tipo === 'TRICICLO' ? 5000 : 10000;
}

function avaliarRevisaoVeiculo(v: Veiculo): {
  vencida: boolean;
  alertaProximo: boolean;
  kmDesdeRevisao: number;
  intervalo: number;
} {
  const intervalo = intervaloRevisaoKm(v.tipo);
  const base = Number(v.kmUltimaRevisao || 0);
  const kmDesdeRevisao = Math.max(0, Number(v.kmAtual || 0) - base);
  return {
    vencida: kmDesdeRevisao >= intervalo,
    alertaProximo: kmDesdeRevisao >= intervalo * 0.85 && kmDesdeRevisao < intervalo,
    kmDesdeRevisao,
    intervalo,
  };
}

export const GestaoVeiculos: React.FC<Props> = ({
  veiculos,
  buscaExterno,
  onSaveVeiculo,
  onDeleteVeiculo,
}) => {
  const { toast, confirmDialog, priorityAlert } = useFeedback();
  const [abaAtiva, setAbaAtiva] = useState<AbaFrota>('VEICULOS');
  const [busca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<string>('TODOS');
  const [filtroStatus, setFiltroStatus] = useState<string>('TODOS');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [veiculoEditando, setVeiculoEditando] = useState<Veiculo | null>(null);
  const [loading, setLoading] = useState(false);

  // OCR state
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrSuccessMsg, setOcrSuccessMsg] = useState('');
  const [ocrErrorMsg, setOcrErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form State Veículo
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [tipo, setTipo] = useState<TipoVeiculo>('MOTO');
  const [ano, setAno] = useState<string>('');
  const [cor, setCor] = useState('');
  const [kmAtual, setKmAtual] = useState<string>('0');
  const [kmUltimaRevisao, setKmUltimaRevisao] = useState<string>('');
  const [status, setStatus] = useState<StatusVeiculo>('DISPONIVEL');
  const [observacoes, setObservacoes] = useState('');
  const [marcasFipe, setMarcasFipe] = useState<MarcaFipe[]>([]);
  const [carregandoMarcasFipe, setCarregandoMarcasFipe] = useState(false);

  // Abastecimentos & Manutenções State
  const [abastecimentos, setAbastecimentos] = useState<FrotaAbastecimento[]>([]);
  const [manutencoes, setManutencoes] = useState<FrotaManutencao[]>([]);
  const [carregandoFrotaExtra, setCarregandoFrotaExtra] = useState(false);
  const [filtroVeiculoExtra, setFiltroVeiculoExtra] = useState<string>('TODOS');

  // Modal Abastecimento
  const [modalAbastAberto, setModalAbastAberto] = useState(false);
  const [abastVeiculoId, setAbastVeiculoId] = useState('');
  const [abastLitros, setAbastLitros] = useState('');
  const [abastValor, setAbastValor] = useState('');
  const [abastKm, setAbastKm] = useState('');
  const [abastPosto, setAbastPosto] = useState('');
  const [abastEntregadorNome, setAbastEntregadorNome] = useState('');
  const [abastGerarConta, setAbastGerarConta] = useState(true);
  const [abastPagoNaHora, setAbastPagoNaHora] = useState(true);
  const [salvandoAbast, setSalvandoAbast] = useState(false);

  // Modal Manutenção
  const [modalManutAberto, setModalManutAberto] = useState(false);
  const [manutVeiculoId, setManutVeiculoId] = useState('');
  const [manutTipo, setManutTipo] = useState<'PREVENTIVA' | 'CORRETIVA'>('PREVENTIVA');
  const [manutDescricao, setManutDescricao] = useState('');
  const [manutOficina, setManutOficina] = useState('');
  const [manutValor, setManutValor] = useState('');
  const [manutKm, setManutKm] = useState('');
  const [manutProximoKm, setManutProximoKm] = useState('');
  const [manutStatus, setManutStatus] = useState<'AGENDADA' | 'EM_ANDAMENTO' | 'CONCLUIDA'>('CONCLUIDA');
  const [manutGerarConta, setManutGerarConta] = useState(true);
  const [salvandoManut, setSalvandoManut] = useState(false);

  const carregarDadosFrotaExtra = async () => {
    setCarregandoFrotaExtra(true);
    try {
      const [resAbast, resManut] = await Promise.all([
        fetch('/api/frota/abastecimentos'),
        fetch('/api/frota/manutencoes'),
      ]);
      if (resAbast.ok) {
        const dataA = await resAbast.json().catch(() => []);
        if (Array.isArray(dataA)) setAbastecimentos(dataA);
      }
      if (resManut.ok) {
        const dataM = await resManut.json().catch(() => []);
        if (Array.isArray(dataM)) setManutencoes(dataM);
      }
    } catch {
      // Silencioso
    } finally {
      setCarregandoFrotaExtra(false);
    }
  };

  useEffect(() => {
    void carregarDadosFrotaExtra();
  }, []);

  useEffect(() => {
    if (!isModalOpen) return;
    const tipoFipe = tipo === 'MOTO' ? 'motos' : tipo === 'CAMINHAO' ? 'caminhoes' : 'carros';
    setCarregandoMarcasFipe(true);
    consultarFipeMarcas(tipoFipe)
      .then((marcas) => {
        setMarcasFipe(marcas || []);
      })
      .catch((err) => {
        console.warn('Erro ao consultar marcas FIPE:', err);
      })
      .finally(() => {
        setCarregandoMarcasFipe(false);
      });
  }, [tipo, isModalOpen]);

  const veiculosRevisaoVencida = useMemo(
    () => veiculos.filter((v) => avaliarRevisaoVeiculo(v).vencida),
    [veiculos]
  );

  const veiculosEmManutencao = useMemo(
    () => veiculos.filter((v) => v.status === 'MANUTENCAO'),
    [veiculos]
  );

  const abrirModalNovo = () => {
    setVeiculoEditando(null);
    setPlaca('');
    setModelo('');
    setTipo('MOTO');
    setAno(new Date().getFullYear().toString());
    setCor('');
    setKmAtual('0');
    setKmUltimaRevisao('');
    setStatus('DISPONIVEL');
    setObservacoes('');
    setOcrSuccessMsg('');
    setOcrErrorMsg('');
    setIsModalOpen(true);
  };

  const abrirModalAbastecimento = (veiculoPre?: Veiculo) => {
    const v = veiculoPre || veiculos[0];
    setAbastVeiculoId(v?.id || '');
    setAbastKm(v ? String(v.kmAtual || 0) : '');
    setAbastLitros('');
    setAbastValor('');
    setAbastPosto('');
    setAbastEntregadorNome('');
    setAbastGerarConta(true);
    setAbastPagoNaHora(true);
    setModalAbastAberto(true);
  };

  const abrirModalManutencao = (veiculoPre?: Veiculo) => {
    const v = veiculoPre || veiculos[0];
    setManutVeiculoId(v?.id || '');
    setManutTipo('PREVENTIVA');
    setManutDescricao('');
    setManutOficina('');
    setManutValor('');
    setManutKm(v ? String(v.kmAtual || 0) : '');
    setManutProximoKm(
      v ? String((v.kmAtual || 0) + intervaloRevisaoKm(v.tipo)) : ''
    );
    setManutStatus('CONCLUIDA');
    setManutGerarConta(true);
    setModalManutAberto(true);
  };

  const handleProcessarDocumento = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setOcrLoading(true);
    setOcrErrorMsg('');
    setOcrSuccessMsg('');

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Falha ao ler arquivo do documento'));
        reader.onload = (evt) => resolve(String(evt.target?.result || ''));
        reader.readAsDataURL(file);
      });

      if (!base64Data) throw new Error('Falha ao ler arquivo do documento');

      const res = await fetch('/api/ocr/veiculo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64Data, mimeType: file.type }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.message || 'Erro ao processar documento');
      }

      const d = data.dados || {};
      if (!isModalOpen) abrirModalNovo();

      if (d.placa) setPlaca(String(d.placa).toUpperCase().replace(/[^A-Z0-9]/g, ''));
      if (d.modelo) setModelo(d.modelo);
      if (d.tipo && ['MOTO', 'CARRO', 'TRICICLO', 'CAMINHAO', 'OUTRO'].includes(d.tipo)) {
        setTipo(d.tipo as TipoVeiculo);
      }
      if (d.ano) setAno(String(d.ano));
      if (d.cor) setCor(d.cor);

      const obsComp: string[] = [];
      if (d.renavam) obsComp.push(`RENAVAM: ${d.renavam}`);
      if (d.chassi) obsComp.push(`Chassi: ${d.chassi}`);
      if (d.observacoes) obsComp.push(d.observacoes);

      if (obsComp.length > 0) {
        setObservacoes((prev) => (prev ? `${prev} | ${obsComp.join(' - ')}` : obsComp.join(' - ')));
      }

      setOcrSuccessMsg('Documento lido com sucesso pela IA! Verifique os dados abaixo.');
    } catch (err: any) {
      console.error('Erro no OCR:', err);
      setOcrErrorMsg(
        'Não foi possível extrair os dados do documento: ' + (err.message || 'Erro desconhecido')
      );
    } finally {
      setOcrLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const abrirModalEdicao = (v: Veiculo) => {
    setOcrErrorMsg('');
    setOcrSuccessMsg('');
    setVeiculoEditando(v);
    setPlaca(v.placa);
    setModelo(v.modelo);
    setTipo(v.tipo);
    setAno(v.ano ? v.ano.toString() : '');
    setCor(v.cor || '');
    setKmAtual(v.kmAtual.toString());
    setKmUltimaRevisao(v.kmUltimaRevisao ? v.kmUltimaRevisao.toString() : '');
    setStatus(v.status);
    setObservacoes(v.observacoes || '');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placa.trim() || !modelo.trim()) {
      toast.aviso('Placa e Modelo são campos obrigatórios!');
      return;
    }

    setLoading(true);
    try {
      await onSaveVeiculo({
        id: veiculoEditando ? veiculoEditando.id : undefined,
        placa: placa.toUpperCase().trim(),
        modelo: modelo.trim(),
        tipo,
        ano: ano ? Number(ano) : undefined,
        cor: cor.trim(),
        kmAtual: Number(kmAtual) || 0,
        kmUltimaRevisao: kmUltimaRevisao ? Number(kmUltimaRevisao) : undefined,
        status,
        observacoes: observacoes.trim(),
      });
      toast.sucesso('Veículo salvo com sucesso!');
      setIsModalOpen(false);
    } catch (err: any) {
      await priorityAlert({
        titulo: 'Erro ao Salvar Veículo',
        mensagem: err.message || String(err),
        nivel: 'critico',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleExcluir = async (v: Veiculo) => {
    const confirmado = await confirmDialog({
      titulo: 'Excluir Veículo?',
      mensagem: `Tem certeza que deseja excluir o veículo ${v.modelo} (${v.placa})?`,
      textoConfirmar: 'Excluir',
      variante: 'perigo',
    });
    if (confirmado) {
      try {
        await onDeleteVeiculo(v.id);
        toast.sucesso(`Veículo ${v.modelo} (${v.placa}) excluído.`);
      } catch (err: any) {
        await priorityAlert({
          titulo: 'Erro ao Excluir Veículo',
          mensagem: err.message || String(err),
          nivel: 'critico',
        });
      }
    }
  };

  const handleSalvarAbastecimento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!abastVeiculoId || !(Number(abastLitros) > 0) || !(Number(abastKm) > 0)) {
      toast.aviso('Selecione o veículo e informe litros e odômetro válidos.');
      return;
    }
    setSalvandoAbast(true);
    try {
      const res = await fetch('/api/frota/abastecimentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          veiculoId: abastVeiculoId,
          litros: Number(abastLitros),
          valorTotal: Number(abastValor) || 0,
          kmOdometro: Number(abastKm),
          posto: abastPosto.trim() || undefined,
          entregadorNome: abastEntregadorNome.trim() || undefined,
          gerarContaPagar: abastGerarConta,
          pagoNaHora: abastPagoNaHora,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao registrar abastecimento');

      toast.sucesso(
        data.consumoKml
          ? `Abastecimento salvo! Consumo calculado: ${data.consumoKml} km/L.`
          : 'Abastecimento registrado com sucesso!'
      );
      setModalAbastAberto(false);
      await carregarDadosFrotaExtra();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao salvar abastecimento');
    } finally {
      setSalvandoAbast(false);
    }
  };

  const handleSalvarManutencao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manutVeiculoId || !manutDescricao.trim()) {
      toast.aviso('Selecione o veículo e informe a descrição da manutenção.');
      return;
    }
    setSalvandoManut(true);
    try {
      const res = await fetch('/api/frota/manutencoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          veiculoId: manutVeiculoId,
          tipo: manutTipo,
          descricao: manutDescricao.trim(),
          oficina: manutOficina.trim() || undefined,
          valorTotal: Number(manutValor) || 0,
          kmOdometro: Number(manutKm) || 0,
          proximoKmRevisao: manutProximoKm ? Number(manutProximoKm) : undefined,
          status: manutStatus,
          gerarContaPagar: manutGerarConta,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao registrar manutenção');

      toast.sucesso('Manutenção registrada com sucesso!');
      setModalManutAberto(false);
      await carregarDadosFrotaExtra();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao salvar manutenção');
    } finally {
      setSalvandoManut(false);
    }
  };

  const handleAtualizarStatusManutencao = async (
    m: FrotaManutencao,
    novoStatus: 'EM_ANDAMENTO' | 'CONCLUIDA'
  ) => {
    try {
      const res = await fetch(`/api/frota/manutencoes/${m.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: novoStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar manutenção');
      toast.sucesso(
        novoStatus === 'CONCLUIDA'
          ? 'Manutenção concluída! Revisão do veículo atualizada.'
          : 'Veículo marcado em manutenção.'
      );
      await carregarDadosFrotaExtra();
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao atualizar status');
    }
  };

  const veiculosFiltrados = veiculos.filter((v) => {
    const termo = (buscaExterno !== undefined ? buscaExterno : busca).toLowerCase();
    const matchBusca =
      (v.placa || '').toLowerCase().includes(termo) ||
      (v.modelo || '').toLowerCase().includes(termo) ||
      (v.cor && v.cor.toLowerCase().includes(termo));
    const matchTipo = filtroTipo === 'TODOS' || v.tipo === filtroTipo;
    const matchStatus = filtroStatus === 'TODOS' || v.status === filtroStatus;
    return matchBusca && matchTipo && matchStatus;
  });

  const abastecimentosFiltrados = abastecimentos.filter(
    (a) => filtroVeiculoExtra === 'TODOS' || a.veiculoId === filtroVeiculoExtra
  );

  const manutencoesFiltradas = manutencoes.filter(
    (m) => filtroVeiculoExtra === 'TODOS' || m.veiculoId === filtroVeiculoExtra
  );

  const excelVeiculos = useExcelGrid(
    veiculosFiltrados,
    {
      modelo: (v) => v.modelo,
      placa: (v) => v.placa,
      status: (v) => v.status,
      kmAtual: (v) => Number(v.kmAtual || 0),
      kmRevisao: (v) => Number(v.kmUltimaRevisao || 0),
      situacaoRevisao: (v) => {
        const r = avaliarRevisaoVeiculo(v);
        return r.vencida ? 'Vencida' : r.alertaProximo ? 'Próxima' : 'Em dia';
      },
    },
    { columnTypes: { kmAtual: 'number', kmRevisao: 'number' }, defaultPageSize: 25 }
  );

  const excelAbastecimentos = useExcelGrid(
    abastecimentosFiltrados,
    {
      data: (a) => a.dataAbastecimento,
      placa: (a) => a.veiculoPlaca,
      posto: (a) => `${a.posto || 'Posto não informado'}${a.entregadorNome ? ` • ${a.entregadorNome}` : ''}`,
      odometro: (a) => Number(a.kmOdometro) || 0,
      litros: (a) => Number(a.litros) || 0,
      consumo: (a) => (a.consumoKml ? Number(a.consumoKml.toFixed(2)) : null),
      valor: (a) => Number(a.valorTotal) || 0,
    },
    { columnTypes: { data: 'date', odometro: 'number', litros: 'number', consumo: 'number', valor: 'currency' }, defaultPageSize: 25 }
  );

  const excelManutencoes = useExcelGrid(
    manutencoesFiltradas,
    {
      data: (m) => m.dataManutencao,
      placa: (m) => m.veiculoPlaca,
      tipo: (m) => `${m.tipo} - ${m.descricao}`,
      odometro: (m) => Number(m.kmOdometro) || 0,
      status: (m) => m.status,
      valor: (m) => Number(m.valorTotal) || 0,
    },
    { columnTypes: { data: 'date', odometro: 'number', valor: 'currency' }, defaultPageSize: 25 }
  );

  const getTipoIcon = (t: TipoVeiculo) => {
    switch (t) {
      case 'MOTO':
        return <Bike className="w-5 h-5 text-blue-600" />;
      case 'CARRO':
        return <Car className="w-5 h-5 text-emerald-600" />;
      case 'CAMINHAO':
      case 'TRICICLO':
        return <Truck className="w-5 h-5 text-purple-600" />;
      default:
        return <Car className="w-5 h-5 text-slate-600" />;
    }
  };

  const getStatusBadge = (s: StatusVeiculo) => {
    switch (s) {
      case 'DISPONIVEL':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Disponível
          </span>
        );
      case 'EM_USO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
            <Bike className="w-3.5 h-3.5" />
            Em Uso
          </span>
        );
      case 'MANUTENCAO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300">
            <Lock className="w-3 h-3" />
            Em Manutenção
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-4 animate-fade-in">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleProcessarDocumento}
        accept="image/*,application/pdf"
        className="hidden"
      />

      <TopBarActions>
        <button
          onClick={() => abrirModalAbastecimento()}
          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
        >
          <Fuel className="w-3.5 h-3.5" />
          <span>Abastecer</span>
        </button>
        <button
          onClick={() => abrirModalManutencao()}
          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
        >
          <Wrench className="w-3.5 h-3.5" />
          <span>Manutenção</span>
        </button>
        <button
          onClick={abrirModalNovo}
          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Novo Veículo</span>
        </button>
      </TopBarActions>

      {/* Alertas Visuais de Revisão Vencida e Veículos Bloqueados em Manutenção */}
      {(veiculosRevisaoVencida.length > 0 || veiculosEmManutencao.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          {veiculosRevisaoVencida.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-black">
                  {veiculosRevisaoVencida.length} veículo(s) com revisão preventiva vencida
                </div>
                <div className="text-[11px] opacity-90">
                  {veiculosRevisaoVencida
                    .map(
                      (v) =>
                        `${v.modelo} (${v.placa}: +${avaliarRevisaoVeiculo(v).kmDesdeRevisao.toLocaleString('pt-BR')} km)`
                    )
                    .join(' • ')}
                </div>
              </div>
            </div>
          )}

          {veiculosEmManutencao.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-black">
                  {veiculosEmManutencao.length} veículo(s) bloqueado(s) em manutenção
                </div>
                <div className="text-[11px] opacity-90">
                  Bloqueados para abertura de novos turnos:{' '}
                  {veiculosEmManutencao.map((v) => `${v.modelo} (${v.placa})`).join(', ')}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <TopBarTabs>
        <SegmentedTabs<AbaFrota>
          tabs={[
            { id: 'VEICULOS', label: 'Veículos', badge: veiculos.length },
            { id: 'ABASTECIMENTOS', label: 'Abastecimentos', badge: abastecimentos.length },
            { id: 'MANUTENCOES', label: 'Manutenções', badge: manutencoes.length },
          ]}
          activeTab={abaAtiva}
          onChange={setAbaAtiva}
          variant="topbar"
          size="sm"
        />
      </TopBarTabs>

      {abaAtiva !== 'VEICULOS' && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <select
            value={filtroVeiculoExtra}
            onChange={(e) => setFiltroVeiculoExtra(e.target.value)}
            className="py-1.5 px-3 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-200"
          >
            <option value="TODOS">Todos os Veículos</option>
            {veiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.modelo} ({v.placa})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* ABA 1: VEÍCULOS */}
      {abaAtiva === 'VEICULOS' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={filtroTipo}
                onChange={(e) => setFiltroTipo(e.target.value)}
                className="py-1 px-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                <option value="TODOS">Todos os Tipos ({veiculos.length})</option>
                <option value="MOTO">Motos</option>
                <option value="CARRO">Carros / Furgões</option>
                <option value="TRICICLO">Triciclos</option>
                <option value="CAMINHAO">Caminhões</option>
                <option value="OUTRO">Outros</option>
              </select>

              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                className="py-1 px-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                <option value="TODOS">Todos os Status</option>
                <option value="DISPONIVEL">Disponíveis</option>
                <option value="EM_USO">Em Uso</option>
                <option value="MANUTENCAO">Em Manutenção</option>
              </select>
            </div>

            {ocrSuccessMsg && (
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {ocrSuccessMsg}
              </span>
            )}
            {ocrErrorMsg && (
              <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" /> {ocrErrorMsg}
              </span>
            )}
          </div>

          {veiculosFiltrados.length === 0 ? (
            <div className="text-center py-12 bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 p-8 shadow-xs">
              <Car className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
              <p className="text-base font-bold text-slate-700 dark:text-slate-200">
                Nenhum veículo encontrado
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Ajuste os filtros de pesquisa ou cadastre um novo veículo para a frota.
              </p>
            </div>
          ) : (
            <div className="bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs overflow-hidden">
              <div className="p-2 empty:hidden">
                <ExcelFilterBadgeBar grid={excelVeiculos} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className={TABLE_THEAD_CLASS}>
                    <tr>
                      <ExcelTh label="Veículo" colKey="modelo" grid={excelVeiculos} />
                      <ExcelTh label="Placa" colKey="placa" grid={excelVeiculos} />
                      <ExcelTh label="Status" colKey="status" grid={excelVeiculos} align="center" />
                      <ExcelTh label="Odômetro" colKey="kmAtual" grid={excelVeiculos} align="right" />
                      <ExcelTh label="Última Revisão" colKey="kmRevisao" grid={excelVeiculos} align="right" />
                      <ExcelTh label="Situação Revisão" colKey="situacaoRevisao" grid={excelVeiculos} />
                      <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium">
                    {excelVeiculos.pagedRows.length === 0 ? (
                      <TableEmptyRow
                        colSpan={7}
                        hasActiveFilters={excelVeiculos.hasActiveFilters}
                        onClearFilters={excelVeiculos.clearAllFilters}
                        emptyMessage="Nenhum veículo encontrado."
                      />
                    ) : excelVeiculos.pagedRows.map((v) => {
                      const rev = avaliarRevisaoVeiculo(v);
                      return (
                        <tr
                          key={v.id}
                          className={`${TABLE_TR_CLASS} group`}
                        >
                          <td className={TABLE_TD_CLASS}>
                            <div className="flex items-center gap-1.5">
                              <span className="text-slate-500 dark:text-slate-400 shrink-0">
                                {getTipoIcon(v.tipo)}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-white text-xs truncate max-w-[180px]" title={`${v.modelo}${v.ano ? ` (${v.ano})` : ''}`}>
                                {v.modelo}
                              </span>
                            </div>
                          </td>
                          <td className={TABLE_TD_CLASS}>
                            <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700">
                              {v.placa}
                            </span>
                          </td>
                          <td className={`${TABLE_TD_CLASS} text-center`}>{getStatusBadge(v.status)}</td>
                          <td className={`${TABLE_TD_CLASS} text-right tabular-nums`}>
                            <span className="font-black text-slate-900 dark:text-white text-xs">
                              {Number(v.kmAtual || 0).toLocaleString('pt-BR')} km
                            </span>
                          </td>
                          <td className={`${TABLE_TD_CLASS} text-right tabular-nums`}>
                            <span className="text-slate-600 dark:text-slate-300 text-xs">
                              {v.kmUltimaRevisao !== undefined
                                ? `${v.kmUltimaRevisao.toLocaleString('pt-BR')} km`
                                : '0 km'}
                            </span>
                          </td>
                          <td className={TABLE_TD_CLASS}>
                            {rev.vencida ? (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-black text-[10px]">
                                Vencida (+{rev.kmDesdeRevisao.toLocaleString('pt-BR')} km)
                              </span>
                            ) : rev.alertaProximo ? (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                                Próxima ({rev.kmDesdeRevisao.toLocaleString('pt-BR')}/{rev.intervalo.toLocaleString('pt-BR')})
                              </span>
                            ) : (
                              <span className="text-[10px] text-emerald-600 font-semibold">
                                Em dia
                              </span>
                            )}
                          </td>
                          <td className={`${TABLE_TD_CLASS} text-right`}>
                            <RowActionMenu
                              primary={{
                                label: 'Editar',
                                icon: <Edit2 className="w-3 h-3" />,
                                onClick: () => abrirModalEdicao(v),
                              }}
                              items={[
                                {
                                  label: 'Registrar Abastecimento',
                                  icon: <Fuel className="w-3.5 h-3.5" />,
                                  variant: 'warning',
                                  onClick: () => abrirModalAbastecimento(v),
                                },
                                {
                                  label: 'Registrar Manutenção',
                                  icon: <Wrench className="w-3.5 h-3.5" />,
                                  onClick: () => abrirModalManutencao(v),
                                },
                                {
                                  label: 'Excluir Veículo',
                                  icon: <Trash2 className="w-3.5 h-3.5" />,
                                  variant: 'danger',
                                  onClick: () => handleExcluir(v),
                                },
                              ]}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <DataTableFooter
                grid={excelVeiculos}
                exportFilename="veiculos"
                exportColumns={[
                  { label: 'Veículo', colKey: 'modelo' },
                  { label: 'Placa', colKey: 'placa' },
                  { label: 'Status', colKey: 'status' },
                  { label: 'Odômetro', colKey: 'kmAtual' },
                  { label: 'Última Revisão', colKey: 'kmRevisao' },
                  { label: 'Situação Revisão', colKey: 'situacaoRevisao' },
                ]}
              />
            </div>
          )}
        </>
      )}

      {/* ABA 2: ABASTECIMENTOS */}
      {abaAtiva === 'ABASTECIMENTOS' && (
        <div className="bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="font-black text-slate-900 dark:text-white text-sm">
                Histórico de Abastecimentos & Consumo (km/L)
              </h3>
              <p className="text-[11px] text-slate-500">
                Atualiza odômetro do veículo e gera despesa na categoria FROTA em Contas a Pagar
              </p>
            </div>
            <button
              type="button"
              onClick={() => abrirModalAbastecimento()}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Lançar Abastecimento</span>
            </button>
          </div>

          {carregandoFrotaExtra ? (
            <div className="py-10 text-center text-xs text-slate-500">Carregando abastecimentos...</div>
          ) : abastecimentosFiltrados.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              <Fuel className="w-10 h-10 mx-auto mb-2 opacity-30" />
              Nenhum abastecimento registrado até o momento.
            </div>
          ) : (
            <>
              <div className="p-2 empty:hidden">
                <ExcelFilterBadgeBar grid={excelAbastecimentos} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className={TABLE_THEAD_CLASS}>
                    <tr>
                      <ExcelTh label="Data" colKey="data" grid={excelAbastecimentos} />
                      <ExcelTh label="Veículo / Placa" colKey="placa" grid={excelAbastecimentos} />
                      <ExcelTh label="Posto / Motorista" colKey="posto" grid={excelAbastecimentos} />
                      <ExcelTh label="Odômetro" colKey="odometro" grid={excelAbastecimentos} align="right" />
                      <ExcelTh label="Litros" colKey="litros" grid={excelAbastecimentos} align="right" />
                      <ExcelTh label="Consumo" colKey="consumo" grid={excelAbastecimentos} align="right" />
                      <ExcelTh label="Valor Total" colKey="valor" grid={excelAbastecimentos} align="right" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {excelAbastecimentos.pagedRows.length === 0 ? (
                      <TableEmptyRow
                        colSpan={7}
                        hasActiveFilters={excelAbastecimentos.hasActiveFilters}
                        onClearFilters={excelAbastecimentos.clearAllFilters}
                        emptyMessage="Nenhum abastecimento encontrado."
                      />
                    ) : excelAbastecimentos.pagedRows.map((a) => (
                      <tr key={a.id} className={TABLE_TR_CLASS}>
                        <td className={`${TABLE_TD_CLASS} font-mono tabular-nums text-[11px]`}>
                          {formatarDataHora(a.dataAbastecimento)}
                        </td>
                        <td className={`${TABLE_TD_CLASS} font-bold text-slate-900 dark:text-white`}>
                          {a.veiculoPlaca}
                        </td>
                        <td className={`${TABLE_TD_CLASS} text-slate-600 dark:text-slate-300 max-w-[200px] truncate`} title={`${a.posto || 'Posto não informado'}${a.entregadorNome ? ` • ${a.entregadorNome}` : ''}`}>
                          {a.posto || 'Posto não informado'}
                          {a.entregadorNome ? ` • ${a.entregadorNome}` : ''}
                        </td>
                        <td className={`${TABLE_TD_CLASS} text-right font-mono tabular-nums`}>
                          {a.kmOdometro.toLocaleString('pt-BR')} km
                        </td>
                        <td className={`${TABLE_TD_CLASS} text-right font-mono tabular-nums`}>
                          {Number(a.litros).toFixed(2)} L
                        </td>
                        <td className={`${TABLE_TD_CLASS} text-right tabular-nums`}>
                          {a.consumoKml ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black font-mono text-[10px]">
                              {a.consumoKml.toFixed(2)} km/L
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className={`${TABLE_TD_CLASS} text-right font-black font-mono tabular-nums text-slate-900 dark:text-white`} title={a.contaPagarId ? 'Conta FROTA vinculada' : undefined}>
                          {formatarMoeda(a.valorTotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DataTableFooter
                grid={excelAbastecimentos}
                exportFilename="abastecimentos"
                exportColumns={[
                  { label: 'Data', colKey: 'data' },
                  { label: 'Veículo / Placa', colKey: 'placa' },
                  { label: 'Posto / Motorista', colKey: 'posto' },
                  { label: 'Odômetro', colKey: 'odometro' },
                  { label: 'Litros', colKey: 'litros' },
                  { label: 'Consumo (km/L)', colKey: 'consumo' },
                  { label: 'Valor Total', colKey: 'valor' },
                ]}
              />
            </>
          )}
        </div>
      )}

      {/* ABA 3: MANUTENÇÕES PREVENTIVAS */}
      {abaAtiva === 'MANUTENCOES' && (
        <div className="bg-[#eaecf0] dark:bg-slate-900/90 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="font-black text-slate-900 dark:text-white text-sm">
                Manutenções Preventivas & Corretivas
              </h3>
              <p className="text-[11px] text-slate-500">
                Ao concluir uma manutenção, o sistema atualiza automaticamente o KM da última revisão do veículo
              </p>
            </div>
            <button
              type="button"
              onClick={() => abrirModalManutencao()}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Manutenção</span>
            </button>
          </div>

          {carregandoFrotaExtra ? (
            <div className="py-10 text-center text-xs text-slate-500">Carregando manutenções...</div>
          ) : manutencoesFiltradas.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              <Wrench className="w-10 h-10 mx-auto mb-2 opacity-30" />
              Nenhuma manutenção registrada até o momento.
            </div>
          ) : (
            <>
              <div className="p-2 empty:hidden">
                <ExcelFilterBadgeBar grid={excelManutencoes} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className={TABLE_THEAD_CLASS}>
                    <tr>
                      <ExcelTh label="Data" colKey="data" grid={excelManutencoes} />
                      <ExcelTh label="Veículo" colKey="placa" grid={excelManutencoes} />
                      <ExcelTh label="Tipo / Descrição" colKey="tipo" grid={excelManutencoes} />
                      <ExcelTh label="Odômetro / Próx." colKey="odometro" grid={excelManutencoes} align="right" />
                      <ExcelTh label="Status" colKey="status" grid={excelManutencoes} align="center" />
                      <ExcelTh label="Valor" colKey="valor" grid={excelManutencoes} align="right" />
                      <th scope="col" className={`${TABLE_TH_CLASS} text-right`}>Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {excelManutencoes.pagedRows.length === 0 ? (
                      <TableEmptyRow
                        colSpan={7}
                        hasActiveFilters={excelManutencoes.hasActiveFilters}
                        onClearFilters={excelManutencoes.clearAllFilters}
                        emptyMessage="Nenhuma manutenção encontrada."
                      />
                    ) : excelManutencoes.pagedRows.map((m) => (
                      <tr key={m.id} className={TABLE_TR_CLASS}>
                      <td className={`${TABLE_TD_CLASS} font-mono tabular-nums text-[11px]`}>
                        {formatarDataHora(m.dataManutencao)}
                      </td>
                      <td className={`${TABLE_TD_CLASS} font-bold text-slate-900 dark:text-white`}>
                        {m.veiculoPlaca}
                      </td>
                      <td className={`${TABLE_TD_CLASS} max-w-[240px] truncate`} title={`${m.descricao}${m.oficina ? ` • Oficina: ${m.oficina}` : ''}`}>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-black mr-1.5 ${
                            m.tipo === 'PREVENTIVA'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {m.tipo}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {m.descricao}
                        </span>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right font-mono tabular-nums`} title={m.proximoKmRevisao ? `Próx: ${m.proximoKmRevisao.toLocaleString('pt-BR')} km` : undefined}>
                        {m.kmOdometro.toLocaleString('pt-BR')} km
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-center`}>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            m.status === 'CONCLUIDA'
                              ? 'bg-emerald-100 text-emerald-800'
                              : m.status === 'EM_ANDAMENTO'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right font-black font-mono tabular-nums text-slate-900 dark:text-white`}>
                        {formatarMoeda(m.valorTotal)}
                      </td>
                      <td className={`${TABLE_TD_CLASS} text-right`}>
                        <RowActionMenu
                          primary={
                            m.status !== 'CONCLUIDA'
                              ? {
                                  label: 'Concluir',
                                  onClick: () => handleAtualizarStatusManutencao(m, 'CONCLUIDA'),
                                  className:
                                    'inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] cursor-pointer',
                                }
                              : undefined
                          }
                          items={
                            m.status === 'AGENDADA'
                              ? [
                                  {
                                    label: 'Iniciar Manutenção',
                                    variant: 'warning',
                                    onClick: () => handleAtualizarStatusManutencao(m, 'EM_ANDAMENTO'),
                                  },
                                ]
                              : []
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DataTableFooter
              grid={excelManutencoes}
              exportFilename="manutencoes"
              exportColumns={[
                { label: 'Data', colKey: 'data' },
                { label: 'Veículo', colKey: 'placa' },
                { label: 'Tipo / Descrição', colKey: 'tipo' },
                { label: 'Odômetro', colKey: 'odometro' },
                { label: 'Status', colKey: 'status' },
                { label: 'Valor', colKey: 'valor' },
              ]}
            />
          </>
          )}
        </div>
      )}

      {/* Modal Cadastrar / Editar Veículo */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-[#eaecf0] dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/50">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Car className="w-5 h-5 text-blue-600" />
                {veiculoEditando ? 'Editar Veículo' : 'Novo Veículo'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="bg-slate-50 dark:bg-slate-900/80 border border-dashed border-blue-300 dark:border-blue-700 rounded-xl p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-lg">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Importar Documento (CRLV)
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Envie foto ou PDF do documento para preencher a placa, modelo e tipo via IA.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={ocrLoading}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-sm transition-all shrink-0 flex items-center gap-1.5"
                >
                  {ocrLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Lendo...
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      Enviar Foto/PDF
                    </>
                  )}
                </button>
              </div>

              {ocrSuccessMsg && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{ocrSuccessMsg}</span>
                </div>
              )}

              {ocrErrorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{ocrErrorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Placa *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="ABC-4E12"
                    value={placa}
                    onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 uppercase bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white font-mono font-semibold focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo do Veículo *
                  </label>
                  <select
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value as TipoVeiculo)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="MOTO">Moto</option>
                    <option value="CARRO">Carro / Furgão</option>
                    <option value="TRICICLO">Triciclo</option>
                    <option value="CAMINHAO">Caminhão</option>
                    <option value="OUTRO">Outro / Bicicleta</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Modelo / Marca *
                  </label>
                  {marcasFipe.length > 0 && (
                    <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold">
                      {carregandoMarcasFipe
                        ? 'Carregando FIPE...'
                        : `Tabela FIPE: ${marcasFipe.length} marcas`}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  list="lista-marcas-fipe"
                  placeholder="Ex: Honda CG 160 Fan, Fiat Fiorino 1.4"
                  value={modelo}
                  onChange={(e) => setModelo(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                />
                <datalist id="lista-marcas-fipe">
                  {marcasFipe.map((m) => (
                    <option key={m.valor} value={m.nome} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Ano
                  </label>
                  <input
                    type="number"
                    placeholder="2023"
                    value={ano}
                    onChange={(e) => setAno(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cor
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Vermelha"
                    value={cor}
                    onChange={(e) => setCor(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status Inicial
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as StatusVeiculo)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="DISPONIVEL">Disponível</option>
                    <option value="EM_USO">Em Uso</option>
                    <option value="MANUTENCAO">Manutenção</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Km Atual (Odômetro) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    placeholder="0"
                    value={kmAtual}
                    onChange={(e) => setKmAtual(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white font-mono focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Km Última Revisão
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Ex: 10000"
                    value={kmUltimaRevisao}
                    onChange={(e) => setKmUltimaRevisao(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white font-mono focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  placeholder="Detalhes sobre suportes, baús, documentos, etc."
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all"
                >
                  {loading ? 'Salvando...' : veiculoEditando ? 'Atualizar' : 'Salvar Veículo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Lançar Abastecimento */}
      {modalAbastAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Fuel className="w-4 h-4 text-amber-600" />
                <span>Registrar Abastecimento</span>
              </h3>
              <button onClick={() => setModalAbastAberto(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSalvarAbastecimento} className="p-4 space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Veículo *
                </label>
                <select
                  value={abastVeiculoId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setAbastVeiculoId(id);
                    const v = veiculos.find((x) => x.id === id);
                    if (v) setAbastKm(String(v.kmAtual || 0));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  {veiculos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.modelo} ({v.placa}) • {v.kmAtual} km
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Litros *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={abastLitros}
                    onChange={(e) => setAbastLitros(e.target.value)}
                    placeholder="12.5"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Valor (R$) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={abastValor}
                    onChange={(e) => setAbastValor(e.target.value)}
                    placeholder="75.00"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Odômetro (KM) *
                  </label>
                  <input
                    type="number"
                    required
                    value={abastKm}
                    onChange={(e) => setAbastKm(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Posto
                  </label>
                  <input
                    type="text"
                    value={abastPosto}
                    onChange={(e) => setAbastPosto(e.target.value)}
                    placeholder="Ex: Posto Shell Centro"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Entregador / Motorista
                  </label>
                  <input
                    type="text"
                    value={abastEntregadorNome}
                    onChange={(e) => setAbastEntregadorNome(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={abastGerarConta}
                  onChange={(e) => setAbastGerarConta(e.target.checked)}
                />
                <span>Lançar despesa em Contas a Pagar (categoria FROTA)</span>
              </label>
              {abastGerarConta && (
                <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer pl-5">
                  <input
                    type="checkbox"
                    checked={abastPagoNaHora}
                    onChange={(e) => setAbastPagoNaHora(e.target.checked)}
                  />
                  <span>Já pago no ato (marcar como PAGA)</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalAbastAberto(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoAbast}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                >
                  {salvandoAbast ? 'Salvando...' : 'Salvar Abastecimento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Lançar Manutenção */}
      {modalManutAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl w-full max-w-md border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Wrench className="w-4 h-4 text-indigo-600" />
                <span>Registrar Manutenção</span>
              </h3>
              <button onClick={() => setModalManutAberto(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSalvarManutencao} className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Veículo *
                  </label>
                  <select
                    value={manutVeiculoId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setManutVeiculoId(id);
                      const v = veiculos.find((x) => x.id === id);
                      if (v) {
                        setManutKm(String(v.kmAtual || 0));
                        setManutProximoKm(
                          String((v.kmAtual || 0) + intervaloRevisaoKm(v.tipo))
                        );
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    {veiculos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.modelo} ({v.placa})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Tipo *
                  </label>
                  <select
                    value={manutTipo}
                    onChange={(e) =>
                      setManutTipo(e.target.value as 'PREVENTIVA' | 'CORRETIVA')
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="PREVENTIVA">Preventiva</option>
                    <option value="CORRETIVA">Corretiva</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  Descrição do Serviço *
                </label>
                <input
                  type="text"
                  required
                  value={manutDescricao}
                  onChange={(e) => setManutDescricao(e.target.value)}
                  placeholder="Ex: Troca de óleo, relação e pastilha de freio"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Valor (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={manutValor}
                    onChange={(e) => setManutValor(e.target.value)}
                    placeholder="180.00"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Odômetro (KM)
                  </label>
                  <input
                    type="number"
                    value={manutKm}
                    onChange={(e) => setManutKm(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Próx. Revisão
                  </label>
                  <input
                    type="number"
                    value={manutProximoKm}
                    onChange={(e) => setManutProximoKm(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Oficina
                  </label>
                  <input
                    type="text"
                    value={manutOficina}
                    onChange={(e) => setManutOficina(e.target.value)}
                    placeholder="Ex: Oficina Moto Express"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Status
                  </label>
                  <select
                    value={manutStatus}
                    onChange={(e) =>
                      setManutStatus(
                        e.target.value as 'AGENDADA' | 'EM_ANDAMENTO' | 'CONCLUIDA'
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="CONCLUIDA">Concluída (Atualiza revisão)</option>
                    <option value="EM_ANDAMENTO">Em Andamento (Bloqueia veículo)</option>
                    <option value="AGENDADA">Agendada</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={manutGerarConta}
                  onChange={(e) => setManutGerarConta(e.target.checked)}
                />
                <span>Lançar despesa em Contas a Pagar (categoria FROTA)</span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalManutAberto(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoManut}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
                >
                  {salvandoManut ? 'Salvando...' : 'Salvar Manutenção'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
