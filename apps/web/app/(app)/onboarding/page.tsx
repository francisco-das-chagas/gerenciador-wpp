/**
 * Onboarding — Fluxo guiado de primeiro acesso.
 *
 * Etapas:
 * 1. Boas-vindas + visão geral
 * 2. Configurar primeira conta WhatsApp (ADMIN+)
 * 3. Importar contatos iniciais (opcional)
 * 4. Verificar templates (sincronizar com Meta)
 * 5. Conclusão → redireciona ao Dashboard
 *
 * Persistência: flag `onboarding_completed` no localStorage.
 * Navegação: acessível via /onboarding; redirecionamento automático
 * no home (page.tsx) se flag ausente e usuário autenticado.
 *
 * UI: Dark Premium Theme — Dark Premium
 */
'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../../lib/auth/auth-context';
import api from '../../../lib/api';

/* ── SVG Icons ── */
const CheckmarkIcon = () => (
  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
  </svg>
);

const CloseIcon = () => (
  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
  </svg>
);

const PhoneIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
  </svg>
);

const UserIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
);

const DocumentIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
  </svg>
);

const ChatIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
  </svg>
);

const ClockIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 2m6-11a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const LockIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
  </svg>
);

const ChartIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
  </svg>
);

const RefreshIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
  </svg>
);

/* ── Types ── */
interface StepConfig {
  id: string;
  title: string;
  description: string;
  icon: string;
}

const STEPS: StepConfig[] = [
  { id: 'welcome', title: 'Bem-vindo!', description: 'Visão geral do Atlas Chat', icon: 'welcome' },
  { id: 'account', title: 'Conta WhatsApp', description: 'Configure sua primeira conta', icon: 'phone' },
  { id: 'contacts', title: 'Contatos', description: 'Importe seus primeiros contatos', icon: 'user' },
  { id: 'templates', title: 'Templates', description: 'Sincronize templates da Meta', icon: 'document' },
  { id: 'done', title: 'Pronto!', description: 'Tudo configurado', icon: 'success' },
];

const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };
function hasRole(r: string, min: string): boolean {
  return (ROLE_LEVEL[r] ?? 0) >= (ROLE_LEVEL[min] ?? 0);
}

/* ── Helper: Render step icons ── */
function renderStepIcon(iconType: string) {
  switch (iconType) {
    case 'phone':
      return <PhoneIcon />;
    case 'user':
      return <UserIcon />;
    case 'document':
      return <DocumentIcon />;
    case 'chat':
      return <ChatIcon />;
    case 'success':
      return <CheckmarkIcon />;
    default:
      return <CheckmarkIcon />;
  }
}

/* ── Page Component ── */
export default function OnboardingPage() {
  const { user } = useAuth();
  const router = useRouter();
  const isAdmin = user ? hasRole(user.role, 'ADMIN') : false;

  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [syncResult, setSyncResult] = useState<string>('');

  /* ── Conta WA form ── */
  const [accountForm, setAccountForm] = useState({
    phoneNumberId: '',
    displayPhone: '',
    accessToken: '',
    businessName: '',
    wabaId: '',
  });
  const [accountCreated, setAccountCreated] = useState(false);

  /* ── Contatos import ── */
  const [contactsJson, setContactsJson] = useState('');
  const [importResult, setImportResult] = useState('');

  /* ── Handlers ── */
  const handleCreateAccount = useCallback(async () => {
    if (!accountForm.phoneNumberId || !accountForm.displayPhone || !accountForm.accessToken) {
      setError('phoneNumberId, telefone e accessToken são obrigatórios.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await api.post('/whatsapp/accounts', accountForm);
      setAccountCreated(true);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { errors?: Array<{ message?: string }> } } })?.response?.data?.errors?.[0]?.message;
      setError(msg ?? 'Erro ao criar conta WhatsApp.');
    } finally {
      setLoading(false);
    }
  }, [accountForm]);

  const handleImportContacts = useCallback(async () => {
    if (!contactsJson.trim()) {
      setImportResult('Cole o JSON de contatos para importar.');
      return;
    }
    setLoading(true);
    setImportResult('');
    try {
      const contacts = JSON.parse(contactsJson);
      if (!Array.isArray(contacts) || contacts.length === 0) {
        setImportResult('O JSON deve ser um array com pelo menos 1 contato.');
        setLoading(false);
        return;
      }
      const res = await api.post<any>('/contacts/import', { contacts });
      const data = res.data;
      setImportResult(`Importados: ${data?.imported ?? 0} | Erros: ${data?.errors?.length ?? 0}`);
    } catch {
      setImportResult('Erro ao importar contatos. Verifique o formato JSON.');
    } finally {
      setLoading(false);
    }
  }, [contactsJson]);

  const handleSyncTemplates = useCallback(async () => {
    setLoading(true);
    setSyncResult('');
    try {
      await api.post('/templates/sync');
      setSyncResult('Sincronização concluída com sucesso!');
    } catch {
      setSyncResult('Erro ao sincronizar. Verifique se há contas com WABA ID configurado.');
    } finally {
      setLoading(false);
    }
  }, []);

  const completeOnboarding = useCallback(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('onboarding_completed', 'true');
    }
    router.push('/dashboard');
  }, [router]);

  const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const prev = () => setStep((s) => Math.max(0, s - 1));
  const skip = () => next();

  /* ── Render Steps ── */
  const renderStepContent = () => {
    switch (STEPS[step].id) {
      case 'welcome':
        return (
          <div className="space-y-4">
            <p className="text-sm text-dark-text-secondary leading-relaxed">
              O <strong className="text-dark-text">Atlas Chat</strong> é sua plataforma completa para gerenciar comunicações
              via WhatsApp Business API. Aqui estão os recursos principais:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { icon: ChatIcon, title: 'Conversas', desc: 'Gerencie todas as conversas em tempo real' },
                { icon: UserIcon, title: 'Contatos', desc: 'Base de contatos com opt-in LGPD' },
                { icon: DocumentIcon, title: 'Templates HSM', desc: 'Templates aprovados pela Meta para envio proativo' },
                { icon: ClockIcon, title: 'Agendamentos', desc: 'Programe envios para datas futuras' },
                { icon: PhoneIcon, title: 'Multi-conta', desc: 'Gerencie múltiplos números WhatsApp' },
                { icon: LockIcon, title: 'LGPD', desc: 'Conformidade total com proteção de dados' },
              ].map((f) => (
                <div
                  key={f.title}
                  className="flex items-start gap-3 p-3.5 rounded-bento-sm transition-all hover:scale-[1.01]"
                  style={{
                    background: 'rgba(255,255,255,0.02)',
                    boxShadow: '0 1px 4px rgba(255,255,255,0.04), inset 0 1px 0 rgba(255,255,255,0.05)',
                  }}
                >
                  <div className="text-dark-text-secondary flex-shrink-0 mt-0.5">
                    <f.icon />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-dark-text">{f.title}</p>
                    <p className="text-xs text-dark-text-secondary mt-0.5">{f.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      case 'account':
        return (
          <div className="space-y-4">
            {!isAdmin ? (
              <div
                className="p-4 rounded-bento-sm text-sm"
                style={{
                  background: 'rgba(245,158,11,0.06)',
                  border: '1px solid rgba(245,158,11,0.15)',
                }}
              >
                <p className="font-semibold text-amber-400">Permissão insuficiente</p>
                <p className="text-amber-400 mt-1">Apenas ADMIN ou OWNER podem configurar contas WhatsApp. Solicite ao administrador da organização.</p>
              </div>
            ) : accountCreated ? (
              <div
                className="p-4 rounded-bento-sm text-sm"
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <p className="font-semibold text-dark-text flex items-center gap-2">
                  <CheckmarkIcon />
                  Conta criada com sucesso!
                </p>
                <p className="text-dark-text-secondary mt-1">Sua primeira conta WhatsApp foi configurada. Você pode adicionar mais em Configurações → Contas WA.</p>
              </div>
            ) : (
              <>
                <p className="text-sm text-dark-text-secondary leading-relaxed">
                  Configure sua primeira conta WhatsApp Business API. Você precisará do <strong className="text-dark-text">Phone Number ID</strong> e <strong className="text-dark-text">Access Token</strong> do painel Meta Business.
                </p>
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-dark-text mb-1.5">Phone Number ID *</label>
                    <input
                      type="text"
                      value={accountForm.phoneNumberId}
                      onChange={(e) => setAccountForm({ ...accountForm, phoneNumberId: e.target.value })}
                      placeholder="Ex: 123456789012345"
                      className="input-dark w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-dark-text mb-1.5">Telefone de exibição *</label>
                    <input
                      type="text"
                      value={accountForm.displayPhone}
                      onChange={(e) => setAccountForm({ ...accountForm, displayPhone: e.target.value })}
                      placeholder="Ex: +55 11 99999-0000"
                      className="input-dark w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-dark-text mb-1.5">Access Token *</label>
                    <input
                      type="password"
                      value={accountForm.accessToken}
                      onChange={(e) => setAccountForm({ ...accountForm, accessToken: e.target.value })}
                      placeholder="Token da Meta Business API"
                      className="input-dark w-full"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-dark-text mb-1.5">Nome da empresa</label>
                      <input
                        type="text"
                        value={accountForm.businessName}
                        onChange={(e) => setAccountForm({ ...accountForm, businessName: e.target.value })}
                        className="input-dark w-full"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-dark-text mb-1.5">WABA ID</label>
                      <input
                        type="text"
                        value={accountForm.wabaId}
                        onChange={(e) => setAccountForm({ ...accountForm, wabaId: e.target.value })}
                        placeholder="Para sincronizar templates"
                        className="input-dark w-full"
                      />
                    </div>
                  </div>
                  <button
                    onClick={handleCreateAccount}
                    disabled={loading}
                    className="btn-dark-primary px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                  >
                    {loading ? (
                      <span className="flex items-center gap-2">
                        <svg width="16" height="16" viewBox="0 0 24 24" className="animate-spin" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10" strokeOpacity="0.3" />
                          <path d="M12 2a10 10 0 0 1 10 10" />
                        </svg>
                        Criando...
                      </span>
                    ) : 'Criar Conta WhatsApp'}
                  </button>
                </div>
              </>
            )}
          </div>
        );

      case 'contacts':
        return (
          <div className="space-y-4">
            <p className="text-sm text-dark-text-secondary leading-relaxed">
              Importe seus contatos iniciais em formato JSON. Cada contato deve ter pelo menos um <code className="bg-dark-bg-card px-1.5 py-0.5 rounded text-dark-text text-xs font-mono">waId</code> (número WhatsApp, 10-15 dígitos).
            </p>
            <textarea
              value={contactsJson}
              onChange={(e) => setContactsJson(e.target.value)}
              placeholder='[{"waId":"5511999990000","name":"João Silva"},{"waId":"5511888880000","name":"Maria Santos"}]'
              rows={5}
              className="input-dark w-full font-mono text-xs resize-none"
            />
            <div className="flex items-center gap-3">
              <button
                onClick={handleImportContacts}
                disabled={loading}
                className="btn-dark-primary px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
              >
                {loading ? 'Importando...' : 'Importar Contatos'}
              </button>
              {importResult && (
                <span className={`text-sm font-medium ${importResult.includes('Erro') ? 'text-teal-400' : 'text-dark-text'}`}>
                  {importResult}
                </span>
              )}
            </div>
          </div>
        );

      case 'templates':
        return (
          <div className="space-y-4">
            <p className="text-sm text-dark-text-secondary leading-relaxed">
              Sincronize seus templates HSM da Meta. Isso importará todos os templates cadastrados na sua conta WABA.
            </p>
            {!isAdmin ? (
              <div
                className="p-3.5 rounded-bento-sm text-sm"
                style={{
                  background: 'rgba(245,158,11,0.06)',
                  border: '1px solid rgba(245,158,11,0.15)',
                }}
              >
                <span className="text-amber-400">Apenas ADMIN ou OWNER podem sincronizar templates.</span>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  onClick={handleSyncTemplates}
                  disabled={loading}
                  className="btn-dark-primary px-5 py-2.5 text-sm font-semibold disabled:opacity-50 flex items-center gap-2"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <svg width="16" height="16" viewBox="0 0 24 24" className="animate-spin" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10" strokeOpacity="0.3" />
                        <path d="M12 2a10 10 0 0 1 10 10" />
                      </svg>
                      Sincronizando...
                    </span>
                  ) : (
                    <>
                      <RefreshIcon />
                      Sincronizar Templates da Meta
                    </>
                  )}
                </button>
                {syncResult && (
                  <span className={`text-sm font-medium ${syncResult.includes('Erro') ? 'text-teal-400' : 'text-dark-text'}`}>
                    {syncResult}
                  </span>
                )}
              </div>
            )}
            <div
              className="p-3.5 rounded-bento-sm text-xs text-dark-text"
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
              }}
            >
              Os templates são sincronizados automaticamente a cada 6 horas. Você pode gerenciá-los em Templates HSM.
            </div>
          </div>
        );

      case 'done':
        return (
          <div className="text-center space-y-5 py-4">
            <div className="flex justify-center">
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center text-white"
                style={{
                  background: 'linear-gradient(145deg, #1E293B 0%, #E2E8F0 100%)',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.15)',
                }}
              >
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
            </div>
            <h3 className="text-xl font-bold text-dark-text">Configuração concluída!</h3>
            <p className="text-dark-text-secondary max-w-md mx-auto text-sm leading-relaxed">
              Seu Atlas Chat está pronto para uso. Você pode acessar todas as funcionalidades
              pelo menu de navegação.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-lg mx-auto">
              {[
                { icon: ChatIcon, label: 'Conversas' },
                { icon: UserIcon, label: 'Contatos' },
                { icon: DocumentIcon, label: 'Templates' },
                { icon: ChartIcon, label: 'Dashboard' },
              ].map((f) => (
                <div
                  key={f.label}
                  className="p-3 rounded-bento-sm text-center"
                  style={{
                    background: 'rgba(255,255,255,0.03)',
                    boxShadow: '0 1px 4px rgba(255,255,255,0.04), inset 0 1px 0 rgba(255,255,255,0.05)',
                  }}
                >
                  <div className="text-dark-text-secondary flex justify-center mb-1.5">
                    <f.icon />
                  </div>
                  <p className="text-xs text-dark-text font-semibold">{f.label}</p>
                </div>
              ))}
            </div>
            <button
              onClick={completeOnboarding}
              className="btn-dark-primary px-6 py-3 text-sm font-semibold mt-2"
            >
              Ir para o Dashboard →
            </button>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
      <div className="min-h-0 flex-1 bg-dark-bg-elevated overflow-y-auto">
        <div className="max-w-2xl mx-auto px-4 py-8">

          {/* ── Stepper — Dark Theme ── */}
          <div className="flex items-center justify-between mb-8">
            {STEPS.map((s, i) => (
              <div key={s.id} className="flex items-center">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold transition-all ${
                    i < step
                      ? 'text-white'
                      : i === step
                        ? 'text-dark-text'
                        : 'text-dark-text-muted'
                  }`}
                  style={
                    i < step
                      ? {
                          background: 'linear-gradient(145deg, #1E293B 0%, #E2E8F0 100%)',
                          boxShadow: '0 2px 8px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.15)',
                        }
                      : i === step
                        ? {
                            background: 'rgba(255,255,255,0.06)',
                            boxShadow: '0 0 0 2px #E2E8F0, inset 0 1px 2px rgba(255,255,255,0.08)',
                          }
                        : {
                            background: 'rgba(255,255,255,0.03)',
                            boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.06)',
                          }
                  }
                >
                  {i < step ? <CheckmarkIcon /> : renderStepIcon(s.icon)}
                </div>
                {i < STEPS.length - 1 && (
                  <div
                    className="hidden sm:block w-12 lg:w-20 h-0.5 mx-1.5 rounded-full transition-colors"
                    style={{
                      background: i < step
                        ? 'linear-gradient(90deg, #E2E8F0 0%, rgba(255,255,255,0.3) 100%)'
                        : 'rgba(255,255,255,0.08)',
                    }}
                  />
                )}
              </div>
            ))}
          </div>

          {/* ── Step Card — Bento ── */}
          <div className="dark-card overflow-hidden">
            {/* Card header */}
            <div
              className="px-6 py-4"
              style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
            >
              <h2 className="text-lg font-bold text-dark-text flex items-center gap-3">
                <div className="text-dark-text-secondary">
                  {renderStepIcon(STEPS[step].icon)}
                </div>
                {STEPS[step].title}
              </h2>
              <p className="text-sm text-dark-text-secondary mt-1">{STEPS[step].description}</p>
            </div>

            {/* Card body */}
            <div className="px-6 py-5">
              {error && (
                <div
                  className="mb-4 px-4 py-3 rounded-bento-sm flex items-center justify-between"
                  style={{
                    background: 'rgba(20,184,166,0.08)',
                    border: '1px solid rgba(20,184,166,0.15)',
                  }}
                >
                  <span className="text-sm text-teal-400">{error}</span>
                  <button onClick={() => setError('')} className="text-teal-400/50 hover:text-teal-400 transition-colors">
                    <CloseIcon />
                  </button>
                </div>
              )}
              {renderStepContent()}
            </div>

            {/* ── Navigation — Footer ── */}
            {STEPS[step].id !== 'done' && (
              <div
                className="flex items-center justify-between px-6 py-4"
                style={{
                  borderTop: '1px solid rgba(255,255,255,0.06)',
                  background: 'rgba(255,255,255,0.02)',
                }}
              >
                <button
                  onClick={prev}
                  disabled={step === 0}
                  className="btn-dark-ghost px-4 py-2 text-sm font-medium disabled:opacity-30"
                >
                  ← Anterior
                </button>
                <div className="flex items-center gap-2">
                  <button
                    onClick={skip}
                    className="btn-dark-ghost px-4 py-2 text-sm font-medium"
                  >
                    Pular
                  </button>
                  <button
                    onClick={next}
                    className="btn-dark-primary px-5 py-2 text-sm font-semibold"
                  >
                    Próximo →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ── Skip All ── */}
          {STEPS[step].id !== 'done' && (
            <div className="text-center mt-5">
              <button
                onClick={completeOnboarding}
                className="text-xs text-dark-text-secondary hover:text-teal-400 transition-colors underline underline-offset-2"
              >
                Pular configuração e ir direto ao Dashboard
              </button>
            </div>
          )}

        </div>
      </div>
    </>
  );
}
