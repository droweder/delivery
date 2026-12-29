import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { Empresa, PlanoEmpresa, Usuario } from '../types';
import { useFeedback } from './FeedbackSystem';

interface LoginScreenProps {
  onLoginSucesso: (usuario: Usuario, empresa?: Empresa | null, token?: string) => void;
}

type ModoTela = 'login' | 'cadastro' | 'redefinir';

function formatarCnpjInput(val: string): string {
  const d = val.replace(/\D/g, '').slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function formatarTelefoneInput(val: string): string {
  const d = val.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSucesso }) => {
  const { toast } = useFeedback();
  const [modo, setModo] = useState<ModoTela>('login');

  // Login principal (exclusivamente Login/E-mail + Senha)
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erroMsg, setErroMsg] = useState<string | null>(null);
  const [sucessoBanner, setSucessoBanner] = useState<string | null>(null);

  // Onboarding Self-Service (14 dias grátis)
  const [etapaCadastro, setEtapaCadastro] = useState<1 | 2>(1);
  const [cadEmpresa, setCadEmpresa] = useState('');
  const [cadCnpj, setCadCnpj] = useState('');
  const [cadTelefone, setCadTelefone] = useState('');
  const [cadCidade, setCadCidade] = useState('');
  const [cadEstado, setCadEstado] = useState('SP');
  const [cadResponsavel, setCadResponsavel] = useState('');
  const [cadEmail, setCadEmail] = useState('');
  const [cadSenha, setCadSenha] = useState('');
  const [cadConfirmarSenha, setCadConfirmarSenha] = useState('');
  const [cadPlano, setCadPlano] = useState<PlanoEmpresa>('PRO');
  const [mostrarCadSenha, setMostrarCadSenha] = useState(false);

  // Modal Esqueci Senha
  const [modalEsqueciAberto, setModalEsqueciAberto] = useState(false);
  const [emailRecuperacao, setEmailRecuperacao] = useState('');
  const [enviandoRecuperacao, setEnviandoRecuperacao] = useState(false);
  const [msgSucessoRecuperacao, setMsgSucessoRecuperacao] = useState<string | null>(null);
  const [tokenDevRecebido, setTokenDevRecebido] = useState<string | null>(null);

  // Redefinir Senha (?reset_token=... ou código manual)
  const [resetToken, setResetToken] = useState('');
  const [novaSenhaReset, setNovaSenhaReset] = useState('');
  const [confirmarSenhaReset, setConfirmarSenhaReset] = useState('');
  const [mostrarResetSenha, setMostrarResetSenha] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tokenUrl = params.get('reset_token') || params.get('token');
    if (tokenUrl && tokenUrl.trim()) {
      setResetToken(tokenUrl.trim());
      setModo('redefinir');
      setErroMsg(null);
    }
  }, []);

  const limparResetTokenDaUrl = () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('reset_token') || url.searchParams.has('token')) {
      url.searchParams.delete('reset_token');
      url.searchParams.delete('token');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  };

  // Fecha modal de recuperação com Escape e limpa estado ao fechar
  useEffect(() => {
    if (!modalEsqueciAberto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalEsqueciAberto(false);
        setMsgSucessoRecuperacao(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalEsqueciAberto]);

  const handleSubmeterLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSucessoBanner(null);

    if (!login.trim()) {
      setErroMsg('Por favor, informe seu e-mail ou login.');
      return;
    }
    if (!senha.trim()) {
      setErroMsg('Por favor, informe sua senha de acesso.');
      return;
    }
    if (!senha.trim()) {
      setErroMsg('Por favor, informe sua senha de acesso.');
      return;
    }

    setCarregando(true);
    setErroMsg(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: login.trim(), senha: senha.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao autenticar.');
      }

      if (data.token) {
        localStorage.setItem('delivery_auth_token', data.token);
      }
      onLoginSucesso(data.usuario, data.empresa, data.token);
    } catch (err: any) {
      setErroMsg(err.message || 'Erro ao realizar login.');
    } finally {
      setCarregando(false);
    }
  };

  const handleSubmeterCadastroGratis = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroMsg(null);
    setSucessoBanner(null);

    if (!cadEmpresa.trim() || !cadResponsavel.trim() || !cadEmail.trim()) {
      setErroMsg('Preencha o nome da empresa, responsável e e-mail de acesso.');
      return;
    }
    if (cadSenha.trim().length < 6) {
      setErroMsg('A senha deve conter no mínimo 6 caracteres.');
      return;
    }
    if (cadSenha.trim() !== cadConfirmarSenha.trim()) {
      setErroMsg('As senhas digitadas não conferem.');
      return;
    }

    setCarregando(true);
    try {
      const res = await fetch('/api/auth/cadastro-gratis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nomeFantasia: cadEmpresa.trim(),
          cnpj: cadCnpj.trim(),
          telefone: cadTelefone.trim(),
          cidade: cadCidade.trim() || 'São Paulo',
          estado: cadEstado.trim().toUpperCase() || 'SP',
          nomeResponsavel: cadResponsavel.trim(),
          email: cadEmail.trim().toLowerCase(),
          senha: cadSenha.trim(),
          plano: cadPlano,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível criar sua conta.');
      }

      if (data.token) {
        localStorage.setItem('delivery_auth_token', data.token);
      }
      toast.sucesso('Conta criada! Seus 14 dias de teste grátis começaram agora.', 'Bem-vindo ao MoveDelivery');
      onLoginSucesso(data.usuario, data.empresa, data.token);
    } catch (err: any) {
      setErroMsg(err.message || 'Erro ao criar conta grátis.');
    } finally {
      setCarregando(false);
    }
  };

  const handleEnviarEsqueciSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailRecuperacao.trim()) return;

    setEnviandoRecuperacao(true);
    setTokenDevRecebido(null);
    try {
      const res = await fetch('/api/auth/esqueci-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailRecuperacao.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao solicitar recuperação.');

      setMsgSucessoRecuperacao(data.mensagem || 'Solicitação de recuperação processada. Verifique seu e-mail.');
      if (data.tokenDesenvolvimento) {
        setTokenDevRecebido(data.tokenDesenvolvimento);
      }
    } catch (err: any) {
      toast.erro(err.message || 'Erro ao enviar e-mail de recuperação.');
    } finally {
      setEnviandoRecuperacao(false);
    }
  };

  const handleSubmeterRedefinirSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroMsg(null);
    setSucessoBanner(null);

    if (!resetToken.trim()) {
      setErroMsg('Informe o código ou token de recuperação.');
      return;
    }
    if (novaSenhaReset.trim().length < 6) {
      setErroMsg('A nova senha deve conter pelo menos 6 caracteres.');
      return;
    }
    if (novaSenhaReset.trim() !== confirmarSenhaReset.trim()) {
      setErroMsg('As novas senhas não conferem.');
      return;
    }

    setCarregando(true);
    try {
      const res = await fetch('/api/auth/redefinir-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: resetToken.trim(),
          novaSenha: novaSenhaReset.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao redefinir senha.');
      }

      limparResetTokenDaUrl();
      setResetToken('');
      setNovaSenhaReset('');
      setConfirmarSenhaReset('');
      setSucessoBanner(data.mensagem || 'Senha redefinida com sucesso! Entre com sua nova senha.');
      setModo('login');
      toast.sucesso('Senha atualizada com sucesso!');
    } catch (err: any) {
      setErroMsg(err.message || 'Erro ao redefinir senha.');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex flex-col justify-center items-center p-3 sm:p-4 safe-pt safe-pb selection:bg-blue-600 selection:text-white relative overflow-hidden">
      {/* Glow Effects Background */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className={`w-full ${modo === 'cadastro' ? 'max-w-md sm:max-w-lg' : 'max-w-sm sm:max-w-md'} relative z-10 transition-all`}>
        {/* Brand Header */}
        <div className="text-center mb-4 sm:mb-6">
          <div className="inline-flex items-center justify-center mb-1.5 sm:mb-2">
            <img
              src="https://phofwpyxbeulodrzfdjq.supabase.co/storage/v1/object/public/imagens_app/movedelivery_logo.png"
              alt="MoveDelivery"
              className="h-14 sm:h-20 w-auto max-w-[220px] sm:max-w-[260px] object-contain drop-shadow-[0_6px_24px_rgba(59,130,246,0.28)]"
            />
          </div>
          <p className="hidden sm:block text-xs text-slate-400 mt-1 max-w-xs mx-auto">
            Gestão de Entregas, PDV Rápido e Logística em Tempo Real
          </p>
        </div>

        {/* Card Principal */}
        <div className="bg-slate-900/90 backdrop-blur-md border border-slate-800 shadow-2xl rounded-2xl sm:rounded-3xl p-5 sm:p-7">
          {modo === 'cadastro' && (
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-800 gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Teste Grátis 14 Dias</span>
                </h2>
                <p className="text-[11px] text-slate-400">
                  Etapa {etapaCadastro} de 2 — {etapaCadastro === 1 ? 'Sua Empresa' : 'Seu Acesso'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModo('login');
                  setEtapaCadastro(1);
                  setErroMsg(null);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Login</span>
              </button>
            </div>
          )}

          {modo === 'redefinir' && (
            <div className="flex items-center justify-between mb-5 pb-4 border-b border-slate-800">
              <div>
                <h2 className="text-base font-black text-white">Redefinir Senha</h2>
                <p className="text-xs text-slate-400">Defina uma nova senha segura para sua conta</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  limparResetTokenDaUrl();
                  setModo('login');
                  setErroMsg(null);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Voltar</span>
              </button>
            </div>
          )}

          {sucessoBanner && (
            <div className="mb-4 p-3.5 bg-emerald-950/60 border border-emerald-800/80 rounded-2xl text-emerald-200 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{sucessoBanner}</span>
            </div>
          )}

          {erroMsg && (
            <div className="mb-4 p-3.5 bg-red-950/60 border border-red-800/80 rounded-2xl text-red-300 text-xs font-semibold flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-red-500 shrink-0 animate-ping" />
              <span>{erroMsg}</span>
            </div>
          )}

          {/* MODO 1: LOGIN PRINCIPAL */}
          {modo === 'login' && (
            <form onSubmit={handleSubmeterLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  E-mail ou Login
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={login}
                    onChange={(e) => setLogin(e.target.value)}
                    placeholder="ex: admin@empresa.com.br"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-300">
                    Senha de Acesso
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailRecuperacao(login.includes('@') ? login : '');
                      setModalEsqueciAberto(true);
                      setMsgSucessoRecuperacao(null);
                      setTokenDevRecebido(null);
                    }}
                    className="text-xs text-blue-400 hover:text-blue-300 font-semibold hover:underline transition-colors cursor-pointer"
                  >
                    Esqueci minha senha
                  </button>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={mostrarSenha ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Digite sua senha"
                    className="w-full pl-10 pr-11 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenha(!mostrarSenha)}
                    title={mostrarSenha ? 'Ocultar senha' : 'Ver senha'}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {mostrarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={carregando}
                className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-blue-400 active:scale-[0.99] text-white font-black text-sm rounded-xl shadow-lg shadow-blue-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {carregando ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Autenticando...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Entrar no Sistema</span>
                  </>
                )}
              </button>

              <div className="pt-3 border-t border-slate-800/80 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setModo('cadastro');
                    setEtapaCadastro(1);
                    setErroMsg(null);
                    setSucessoBanner(null);
                  }}
                  className="text-xs text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Não tem conta? <span className="text-amber-400 font-bold">Criar conta grátis — 14 dias</span>
                </button>
              </div>
            </form>
          )}

          {/* MODO 2: ONBOARDING SELF-SERVICE (14 DIAS GRÁTIS EM 2 ETAPAS) */}
          {modo === 'cadastro' && (
            <form onSubmit={handleSubmeterCadastroGratis} className="space-y-3.5 text-xs">
              {/* Indicador de progresso em 2 etapas */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEtapaCadastro(1);
                    setErroMsg(null);
                  }}
                  className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                    etapaCadastro === 1
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  1. Sua Empresa
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!cadEmpresa.trim()) {
                      setErroMsg('Informe o nome da empresa para continuar.');
                      return;
                    }
                    setErroMsg(null);
                    setEtapaCadastro(2);
                  }}
                  className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                    etapaCadastro === 2
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  2. Seu Acesso
                </button>
              </div>

              {etapaCadastro === 1 ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-300 mb-1">
                        Nome da Empresa / Distribuidora *
                      </label>
                      <input
                        type="text"
                        required
                        value={cadEmpresa}
                        onChange={(e) => setCadEmpresa(e.target.value)}
                        placeholder="Ex: Disk Gás & Água Central"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">CNPJ (opcional)</label>
                      <input
                        type="text"
                        value={cadCnpj}
                        onChange={(e) => setCadCnpj(formatarCnpjInput(e.target.value))}
                        placeholder="00.000.000/0001-00"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Telefone / WhatsApp</label>
                      <input
                        type="text"
                        value={cadTelefone}
                        onChange={(e) => setCadTelefone(formatarTelefoneInput(e.target.value))}
                        placeholder="(11) 99999-9999"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Cidade</label>
                      <input
                        type="text"
                        value={cadCidade}
                        onChange={(e) => setCadCidade(e.target.value)}
                        placeholder="São Paulo"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">UF</label>
                        <input
                          type="text"
                          maxLength={2}
                          value={cadEstado}
                          onChange={(e) => setCadEstado(e.target.value.toUpperCase())}
                          placeholder="SP"
                          className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-center font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">Plano Trial</label>
                        <select
                          value={cadPlano}
                          onChange={(e) => setCadPlano(e.target.value as PlanoEmpresa)}
                          className="w-full px-2 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                        >
                          <option value="PRO">PRO (14d)</option>
                          <option value="BASICO">BÁSICO (14d)</option>
                          <option value="ENTERPRISE">ENTERPRISE (14d)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (!cadEmpresa.trim()) {
                        setErroMsg('Informe o nome da sua empresa para continuar.');
                        return;
                      }
                      setErroMsg(null);
                      setEtapaCadastro(2);
                    }}
                    className="w-full py-3 px-4 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-black text-sm rounded-xl shadow-lg shadow-amber-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Continuar para Seu Acesso →</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Seu Nome (Admin) *</label>
                      <input
                        type="text"
                        required
                        value={cadResponsavel}
                        onChange={(e) => setCadResponsavel(e.target.value)}
                        placeholder="Ex: Carlos Souza"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">E-mail de Acesso *</label>
                      <input
                        type="email"
                        required
                        value={cadEmail}
                        onChange={(e) => setCadEmail(e.target.value.toLowerCase().trim())}
                        placeholder="admin@suaempresa.com.br"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Senha (mín. 6 chars) *</label>
                      <div className="relative">
                        <input
                          type={mostrarCadSenha ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={cadSenha}
                          onChange={(e) => setCadSenha(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          className="w-full px-3.5 pr-9 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarCadSenha(!mostrarCadSenha)}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-white cursor-pointer"
                        >
                          {mostrarCadSenha ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-300 mb-1">Confirmar Senha *</label>
                      <input
                        type={mostrarCadSenha ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={cadConfirmarSenha}
                        onChange={(e) => setCadConfirmarSenha(e.target.value)}
                        placeholder="Repita a senha"
                        className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEtapaCadastro(1);
                        setErroMsg(null);
                      }}
                      className="px-3.5 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl border border-slate-700 transition-all cursor-pointer shrink-0"
                    >
                      ← Voltar
                    </button>
                    <button
                      type="submit"
                      disabled={carregando}
                      className="flex-1 py-3 px-4 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-black text-sm rounded-xl shadow-lg shadow-amber-500/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {carregando ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Preparando...</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          <span>Começar 14 Dias Grátis</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {/* MODO 3: REDEFINIR SENHA (?reset_token=... ou código manual) */}
          {modo === 'redefinir' && (
            <form onSubmit={handleSubmeterRedefinirSenha} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-300 mb-1.5">
                  Token / Código de Recuperação *
                </label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Cole o token recebido no link de recuperação"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-amber-300 font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span>Nova Senha (mín. 6 caracteres) *</span>
                  <button
                    type="button"
                    onClick={() => setMostrarResetSenha(!mostrarResetSenha)}
                    className="text-[11px] text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {mostrarResetSenha ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{mostrarResetSenha ? 'Ocultar' : 'Mostrar'}</span>
                  </button>
                </label>
                <input
                  type={mostrarResetSenha ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={novaSenhaReset}
                  onChange={(e) => setNovaSenhaReset(e.target.value)}
                  placeholder="Digite a nova senha"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1.5">
                  Confirmar Nova Senha *
                </label>
                <input
                  type={mostrarResetSenha ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmarSenhaReset}
                  onChange={(e) => setConfirmarSenhaReset(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <button
                type="submit"
                disabled={carregando}
                className="w-full py-3 px-4 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-black text-sm rounded-xl shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {carregando ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Atualizando senha...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Salvar Nova Senha</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Modal Esqueci Minha Senha */}
      {modalEsqueciAberto && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 safe-pt safe-pb">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-500/20 text-blue-400 rounded-xl border border-blue-500/30">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Recuperar Senha</h3>
                  <p className="text-xs text-slate-400">Restauração segura de acesso</p>
                </div>
              </div>
            </div>

            {msgSucessoRecuperacao ? (
              <div className="p-4 bg-emerald-950/60 border border-emerald-800 rounded-2xl text-emerald-200 text-xs space-y-3">
                <div className="flex items-center gap-2 font-bold text-emerald-300">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>Solicitação processada!</span>
                </div>
                <p className="leading-relaxed">{msgSucessoRecuperacao}</p>
                {tokenDevRecebido && (
                  <div className="p-2.5 bg-slate-950 border border-slate-700 rounded-xl space-y-1">
                    <span className="text-[10px] text-amber-400 font-bold uppercase block">
                      Token gerado (ambiente de desenvolvimento):
                    </span>
                    <code className="text-[11px] font-mono text-white break-all">{tokenDevRecebido}</code>
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (tokenDevRecebido) setResetToken(tokenDevRecebido);
                      setModalEsqueciAberto(false);
                      setMsgSucessoRecuperacao(null);
                      setModo('redefinir');
                    }}
                    className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    Já tenho o código / Redefinir Senha Agora
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalEsqueciAberto(false);
                      setMsgSucessoRecuperacao(null);
                    }}
                    className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl transition-all cursor-pointer"
                  >
                    Voltar ao Login
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleEnviarEsqueciSenha} className="space-y-4">
                <p className="text-xs text-slate-300 leading-relaxed">
                  Informe o e-mail cadastrado na sua conta. Nós enviaremos um link seguro{' '}
                  <code className="text-blue-300">?reset_token=...</code> para você definir uma nova senha imediatamente.
                </p>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Seu E-mail Cadastrado
                  </label>
                  <input
                    type="email"
                    required
                    value={emailRecuperacao}
                    onChange={(e) => setEmailRecuperacao(e.target.value)}
                    placeholder="ex: seu.email@empresa.com.br"
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setModalEsqueciAberto(false);
                      setEmailRecuperacao('');
                      setMsgSucessoRecuperacao(null);
                      setModo('redefinir');
                    }}
                    className="text-[11px] text-blue-400 hover:underline font-semibold cursor-pointer"
                  >
                    Já tenho um código
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setModalEsqueciAberto(false)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl transition-all cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={enviandoRecuperacao}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 shadow-md disabled:opacity-50 cursor-pointer"
                    >
                      {enviandoRecuperacao ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Enviando...</span>
                        </>
                      ) : (
                        <span>Enviar Link</span>
                      )}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
