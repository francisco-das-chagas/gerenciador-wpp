/**
 * Templates — Página de gestão de Templates HSM WhatsApp.
 *
 * Features:
 * - KPIs: total, aprovados, pendentes, rejeitados
 * - Listagem paginada com filtros (status, categoria, conta, busca)
 * - Visualização de componentes (Header, Body, Footer, Buttons)
 * - Criação de template (submissão à Meta)
 * - Sincronização com Meta API
 * - Exclusão (Meta + soft delete local)
 * - Quality Score badge (GREEN/YELLOW/RED)
 * - RBAC: VIEWER visualiza, ADMIN+ cria/sincroniza/exclui
 *
 * UI: Dark Premium Theme — Dark Premium
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../../lib/auth/auth-context';
import api from '../../../lib/api';
import { extractErrorMessage } from '../../../lib/extract-error';

/* ── Types ── */
interface TemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  text?: string;
  buttons?: TemplateButton[];
}

interface TemplateButton {
  type: 'PHONE_NUMBER' | 'URL' | 'QUICK_REPLY';
  text: string;
  phone_number?: string;
  url?: string;
}

interface Template {
  id: string;
  name: string;
  language: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAUSED' | 'DISABLED' | 'IN_APPEAL';
  components: TemplateComponent[];
  waTemplateId: string | null;
  rejectedReason: string | null;
  qualityScore: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
  whatsappAccountId: string;
  whatsappAccount?: { displayPhone: string; businessName: string | null };
}

interface TemplateStats {
  total: number;
  byStatus: Record<string, number>;
  byCategory: Record<string, number>;
}

interface WaAccount {
  id: string;
  displayPhone: string;
  businessName: string | null;
  isActive: boolean;
}

interface PaginatedResponse<T> {
  data: T[];
  meta?: { totalPages: number; page: number; total: number };
}

type CategoryType = 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';

/* ── Constants ── */
const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };
function hasRole(r: string, min: string): boolean {
  return (ROLE_LEVEL[r] ?? 0) >= (ROLE_LEVEL[min] ?? 0);
}

const STATUS_BADGE: Record<string, { label: string; bg: string; text: string; border: string }> = {
  APPROVED:  { label: 'Aprovado',   bg: 'rgba(255,255,255,0.06)',  text: '#E2E8F0', border: 'rgba(255,255,255,0.10)' },
  PENDING:   { label: 'Pendente',   bg: 'rgba(180,140,20,0.08)', text: '#8B6914', border: 'rgba(180,140,20,0.12)' },
  REJECTED:  { label: 'Rejeitado',  bg: 'rgba(20,184,166,0.08)', text: '#14B8A6', border: 'rgba(20,184,166,0.12)' },
  PAUSED:    { label: 'Pausado',    bg: 'rgba(124,134,149,0.08)', text: '#5A6A80', border: 'rgba(124,134,149,0.12)' },
  DISABLED:  { label: 'Desativado', bg: 'rgba(124,134,149,0.06)', text: '#5A6A80', border: 'rgba(124,134,149,0.10)' },
  IN_APPEAL: { label: 'Em Recurso', bg: 'rgba(180,100,20,0.08)', text: '#8B5014', border: 'rgba(180,100,20,0.12)' },
};

const CATEGORY_LABEL: Record<string, string> = {
  UTILITY: 'Utilidade',
  MARKETING: 'Marketing',
  AUTHENTICATION: 'Autenticação',
};

const QUALITY_BADGE: Record<string, { label: string; color: string }> = {
  GREEN:   { label: '● Verde',    color: '#E2E8F0' },
  YELLOW:  { label: '● Amarelo',  color: '#8B6914' },
  RED:     { label: '● Vermelho', color: '#14B8A6' },
  UNKNOWN: { label: '● N/D',      color: '#5A6A80' },
};

const LANGUAGE_OPTIONS = [
  { value: 'pt_BR', label: 'Português (BR)' },
  { value: 'en_US', label: 'English (US)' },
  { value: 'es',    label: 'Español' },
];

/* ── Page Component ── */
export default function TemplatesPage() {
  const { user } = useAuth();
  const isAdmin = user ? hasRole(user.role, 'ADMIN') : false;

  /* ── State: Data ── */
  const [templates, setTemplates] = useState<Template[]>([]);
  const [stats, setStats] = useState<TemplateStats | null>(null);
  const [accounts, setAccounts] = useState<WaAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  /* ── State: Filters ── */
  const [filterStatus, setFilterStatus] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterAccount, setFilterAccount] = useState('');
  const [search, setSearch] = useState('');

  /* ── State: Modals ── */
  const [showCreate, setShowCreate] = useState(false);
  const [showDetail, setShowDetail] = useState<Template | null>(null);
  const [showDelete, setShowDelete] = useState<Template | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  /* ── State: Create Form ── */
  const [createForm, setCreateForm] = useState({
    name: '',
    language: 'pt_BR',
    category: 'MARKETING' as CategoryType,
    whatsappAccountId: '',
    headerText: '',
    bodyText: '',
    footerText: '',
  });

  /* ── Fetch ── */
  const fetchTemplates = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (filterStatus) params.set('status', filterStatus);
      if (filterCategory) params.set('category', filterCategory);
      if (filterAccount) params.set('whatsappAccountId', filterAccount);
      if (search) params.set('name', search);

      const res = await api.get<PaginatedResponse<Template>>(`/templates?${params}`);
      const body = res.data as unknown as PaginatedResponse<Template>;
      setTemplates(body.data ?? []);
      setTotalPages(body.meta?.totalPages ?? 1);
      setError('');
    } catch {
      setError('Erro ao carregar templates.');
    } finally {
      setLoading(false);
    }
  }, [page, filterStatus, filterCategory, filterAccount, search]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await api.get<TemplateStats>('/templates/stats');
      setStats(res.data ?? null);
    } catch { /* silent */ }
  }, []);

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await api.get<{ items: WaAccount[] } | WaAccount[]>('/whatsapp/accounts');
      const items = Array.isArray(res.data) ? res.data : (res.data as { items: WaAccount[] }).items ?? [];
      setAccounts(items.filter((a) => a.isActive));
    } catch { /* silent */ }
  }, []);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);
  useEffect(() => { fetchStats(); fetchAccounts(); }, [fetchStats, fetchAccounts]);

  /* ── Handlers ── */
  const handleSync = async () => {
    if (!isAdmin || syncing) return;
    setSyncing(true);
    try {
      await api.post('/templates/sync');
      await Promise.all([fetchTemplates(), fetchStats()]);
    } catch {
      setError('Erro ao sincronizar com Meta.');
    } finally {
      setSyncing(false);
    }
  };

  const handleCreate = async () => {
    if (!isAdmin || actionLoading) return;
    if (!createForm.name || !/^[a-z][a-z0-9_]*$/.test(createForm.name)) {
      setError('Nome: apenas letras minúsculas, números e underscores, iniciando com letra.');
      return;
    }
    if (!createForm.bodyText.trim()) {
      setError('O corpo (body) do template é obrigatório.');
      return;
    }
    if (!createForm.whatsappAccountId) {
      setError('Selecione uma conta WhatsApp.');
      return;
    }

    setActionLoading(true);
    try {
      const components: TemplateComponent[] = [];
      if (createForm.headerText.trim()) {
        components.push({ type: 'HEADER', format: 'TEXT', text: createForm.headerText.trim() });
      }
      components.push({ type: 'BODY', text: createForm.bodyText.trim() });
      if (createForm.footerText.trim()) {
        components.push({ type: 'FOOTER', text: createForm.footerText.trim() });
      }

      await api.post('/templates', {
        name: createForm.name,
        language: createForm.language,
        category: createForm.category,
        components,
        whatsappAccountId: createForm.whatsappAccountId,
      });

      setShowCreate(false);
      setCreateForm({ name: '', language: 'pt_BR', category: 'MARKETING', whatsappAccountId: '', headerText: '', bodyText: '', footerText: '' });
      await Promise.all([fetchTemplates(), fetchStats()]);
    } catch (err: unknown) {
      setError(extractErrorMessage(err, 'Erro ao criar template.'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!showDelete || actionLoading) return;
    setActionLoading(true);
    try {
      await api.delete(`/templates/${showDelete.id}`);
      setShowDelete(null);
      await Promise.all([fetchTemplates(), fetchStats()]);
    } catch {
      setError('Erro ao excluir template.');
    } finally {
      setActionLoading(false);
    }
  };

  const resetFilters = () => {
    setFilterStatus('');
    setFilterCategory('');
    setFilterAccount('');
    setSearch('');
    setPage(1);
  };

  /* ── Render Helpers ── */
  const renderStatusBadge = (status: string) => {
    const b = STATUS_BADGE[status] ?? { label: status, bg: 'rgba(124,134,149,0.06)', text: '#5A6A80', border: 'rgba(124,134,149,0.10)' };
    return (
      <span
        className="px-2.5 py-0.5 rounded-full text-xs font-medium"
        style={{ background: b.bg, color: b.text, border: `1px solid ${b.border}` }}
      >
        {b.label}
      </span>
    );
  };

  const renderQualityBadge = (score: string | null) => {
    const q = QUALITY_BADGE[score ?? 'UNKNOWN'] ?? QUALITY_BADGE['UNKNOWN'];
    return <span className="text-xs font-medium" style={{ color: q?.color ?? '#5A6A80' }}>{q?.label ?? score}</span>;
  };

  const renderComponents = (components: TemplateComponent[]) => {
    return (
      <div className="space-y-2 text-sm">
        {components.map((c, i) => (
          <div
            key={i}
            className="pl-3"
            style={{ borderLeft: '2px solid rgba(255,255,255,0.10)' }}
          >
            <span className="text-xs font-semibold text-dark-text-secondary uppercase">{c.type}</span>
            {c.format && c.format !== 'TEXT' && (
              <span className="ml-1 text-xs text-dark-text-secondary/60">({c.format})</span>
            )}
            {c.text && <p className="text-dark-text mt-0.5 whitespace-pre-wrap">{c.text}</p>}
            {c.buttons && c.buttons.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {c.buttons.map((btn, j) => {
                  let iconSvg = null;
                  if (btn.type === 'URL') {
                    iconSvg = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></svg>;
                  } else if (btn.type === 'PHONE_NUMBER') {
                    iconSvg = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" /></svg>;
                  } else {
                    iconSvg = <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 10l-5 5 5 5M15 10l5 5-5 5" /></svg>;
                  }
                  return (
                    <span key={j} className="badge-navy inline-flex items-center gap-1 text-xs">
                      {iconSvg}
                      {btn.text}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      <div className="min-h-0 flex-1 bg-dark-bg-elevated overflow-y-auto">
        <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">

          {/* ── Header ── */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-dark-text">Templates HSM</h1>
              <p className="text-sm text-dark-text-secondary mt-1">Gerencie templates de mensagem aprovados pela Meta</p>
            </div>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <>
                  <button
                    onClick={handleSync}
                    disabled={syncing}
                    className="btn-dark-ghost px-4 py-2 text-sm font-medium flex items-center gap-2 disabled:opacity-50"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={syncing ? 'animate-spin' : ''}>
                      <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36M20.49 15a9 9 0 0 1-14.85 3.36" />
                    </svg>
                    {syncing ? 'Sincronizando...' : 'Sincronizar Meta'}
                  </button>
                  <button
                    onClick={() => setShowCreate(true)}
                    className="btn-dark-primary px-4 py-2 text-sm font-medium"
                  >
                    + Novo Template
                  </button>
                </>
              )}
            </div>
          </div>

          {/* ── Error ── */}
          {error && (
            <div
              className="px-4 py-3 rounded-bento-sm flex items-center justify-between text-sm"
              style={{
                background: 'rgba(20,184,166,0.08)',
                border: '1px solid rgba(20,184,166,0.15)',
              }}
            >
              <span className="text-teal-400">{error}</span>
              <button onClick={() => setError('')} className="text-teal-400/50 hover:text-teal-400 transition-colors" aria-label="Fechar mensagem de erro">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6l-12 12M6 6l12 12" /></svg>
              </button>
            </div>
          )}

          {/* ── KPIs — Bento Grid ── */}
          {stats && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Total', value: stats.total, accent: false },
                { label: 'Aprovados', value: stats.byStatus?.APPROVED ?? 0, accent: true },
                { label: 'Pendentes', value: stats.byStatus?.PENDING ?? 0, accent: false },
                { label: 'Rejeitados', value: stats.byStatus?.REJECTED ?? 0, accent: false },
              ].map((kpi, i) => (
                <div
                  key={i}
                  className="dark-card p-4"
                  style={{ animationDelay: `${i * 60}ms` }}
                >
                  <p className={`text-xs uppercase font-semibold tracking-wide ${kpi.accent ? 'text-teal-400' : 'text-dark-text-secondary'}`}>
                    {kpi.label}
                  </p>
                  <p className="text-2xl font-bold text-dark-text mt-1">{kpi.value}</p>
                </div>
              ))}
            </div>
          )}

          {/* ── Filters — Bento Card ── */}
          <div className="dark-card p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                placeholder="Buscar por nome..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="input-dark"
              />
              <select
                value={filterStatus}
                onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
                className="input-dark"
              >
                <option value="">Todos os status</option>
                {Object.entries(STATUS_BADGE).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
              <select
                value={filterCategory}
                onChange={(e) => { setFilterCategory(e.target.value); setPage(1); }}
                className="input-dark"
              >
                <option value="">Todas as categorias</option>
                {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              <select
                value={filterAccount}
                onChange={(e) => { setFilterAccount(e.target.value); setPage(1); }}
                className="input-dark"
              >
                <option value="">Todas as contas</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.displayPhone} {a.businessName ? `(${a.businessName})` : ''}</option>
                ))}
              </select>
              <button
                onClick={resetFilters}
                className="btn-dark-ghost px-3 py-2 text-sm"
              >
                Limpar filtros
              </button>
            </div>
          </div>

          {/* ── Table — Bento Card ── */}
          <div className="dark-card overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <div className="w-6 h-6 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : templates.length === 0 ? (
              <div className="text-center py-12">
                <div
                  className="w-14 h-14 mx-auto mb-3 rounded-full flex items-center justify-center"
                  style={{
                    background: 'linear-gradient(145deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)',
                    boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.06)',
                  }}
                >
                  <svg className="w-7 h-7 text-dark-text-secondary/60" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                  </svg>
                </div>
                <p className="text-lg font-medium text-dark-text">Nenhum template encontrado</p>
                <p className="text-sm mt-1 text-dark-text-secondary">Crie um novo ou sincronize com a Meta.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr
                      className="text-xs text-dark-text-secondary uppercase"
                      style={{
                        background: 'rgba(255,255,255,0.03)',
                        boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.06)',
                      }}
                    >
                      <th className="px-4 py-3 text-left font-semibold">Nome</th>
                      <th className="px-4 py-3 text-left font-semibold">Idioma</th>
                      <th className="px-4 py-3 text-left font-semibold">Categoria</th>
                      <th className="px-4 py-3 text-left font-semibold">Status</th>
                      <th className="px-4 py-3 text-left font-semibold">Qualidade</th>
                      <th className="px-4 py-3 text-left font-semibold">Conta</th>
                      <th className="px-4 py-3 text-left font-semibold">Atualizado</th>
                      <th className="px-4 py-3 text-right font-semibold">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dark-text/5">
                    {templates.map((t) => (
                      <tr key={t.id} className="hover:bg-teal-400/[0.02] transition-colors">
                        <td className="px-4 py-3">
                          <button
                            onClick={() => setShowDetail(t)}
                            className="text-dark-text hover:text-teal-400 font-medium transition-colors"
                          >
                            {t.name}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-dark-text-secondary">{t.language}</td>
                        <td className="px-4 py-3">
                          <span className="badge-navy text-xs">
                            {CATEGORY_LABEL[t.category] ?? t.category}
                          </span>
                        </td>
                        <td className="px-4 py-3">{renderStatusBadge(t.status)}</td>
                        <td className="px-4 py-3">{renderQualityBadge(t.qualityScore)}</td>
                        <td className="px-4 py-3 text-dark-text-secondary text-xs">
                          {t.whatsappAccount?.displayPhone ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-dark-text-secondary text-xs">
                          {new Date(t.updatedAt).toLocaleDateString('pt-BR')}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => setShowDetail(t)}
                              className="p-1.5 text-dark-text-secondary hover:text-dark-text hover:bg-teal-400/[0.06] rounded-bento-sm transition-colors"
                              title="Ver detalhes"
                              aria-label="Ver detalhes do template"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                            </button>
                            {isAdmin && (
                              <button
                                onClick={() => setShowDelete(t)}
                                className="p-1.5 text-teal-400/50 hover:text-teal-400 hover:bg-teal-400/[0.06] rounded-bento-sm transition-colors"
                                title="Excluir"
                                aria-label="Excluir template"
                              >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination — Satin Footer */}
            {totalPages > 1 && (
              <div
                className="flex items-center justify-between px-4 py-3"
                style={{
                  background: 'rgba(255,255,255,0.02)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)',
                }}
              >
                <p className="text-xs text-dark-text-secondary">
                  Página {page} de {totalPages}
                </p>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setPage(Math.max(1, page - 1))}
                    disabled={page === 1}
                    className="btn-dark-ghost px-3 py-1 text-xs disabled:opacity-40"
                  >
                    Anterior
                  </button>
                  <button
                    onClick={() => setPage(Math.min(totalPages, page + 1))}
                    disabled={page === totalPages}
                    className="btn-dark-ghost px-3 py-1 text-xs disabled:opacity-40"
                  >
                    Próxima
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ══════════ Modal: Criar Template ══════════ */}
          {showCreate && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
              <div className="dark-card w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
                <div className="p-6">
                  <h2 className="text-lg font-bold text-dark-text mb-4">Novo Template HSM</h2>

                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-dark-text mb-1.5">
                        Nome do template <span className="text-teal-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={createForm.name}
                        onChange={(e) => setCreateForm({ ...createForm, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
                        placeholder="ex: order_confirmation"
                        className="input-dark w-full font-mono"
                      />
                      <p className="text-xs text-dark-text-secondary mt-1">Letras minúsculas, números e underscores. Deve iniciar com letra.</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-medium text-dark-text mb-1.5">Idioma <span className="text-teal-400">*</span></label>
                        <select
                          value={createForm.language}
                          onChange={(e) => setCreateForm({ ...createForm, language: e.target.value })}
                          className="input-dark w-full"
                        >
                          {LANGUAGE_OPTIONS.map((l) => (
                            <option key={l.value} value={l.value}>{l.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-dark-text mb-1.5">Categoria <span className="text-teal-400">*</span></label>
                        <select
                          value={createForm.category}
                          onChange={(e) => setCreateForm({ ...createForm, category: e.target.value as CategoryType })}
                          className="input-dark w-full"
                        >
                          {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                            <option key={k} value={k}>{v}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-dark-text mb-1.5">Conta WhatsApp <span className="text-teal-400">*</span></label>
                      <select
                        value={createForm.whatsappAccountId}
                        onChange={(e) => setCreateForm({ ...createForm, whatsappAccountId: e.target.value })}
                        className="input-dark w-full"
                      >
                        <option value="">Selecione...</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.displayPhone} {a.businessName ? `(${a.businessName})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-dark-text mb-1.5">
                        Header <span className="text-dark-text-secondary text-xs">(opcional)</span>
                      </label>
                      <input
                        type="text"
                        value={createForm.headerText}
                        onChange={(e) => setCreateForm({ ...createForm, headerText: e.target.value })}
                        placeholder="Texto do cabeçalho"
                        className="input-dark w-full"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-dark-text mb-1.5">Body <span className="text-teal-400">*</span></label>
                      <textarea
                        value={createForm.bodyText}
                        onChange={(e) => setCreateForm({ ...createForm, bodyText: e.target.value })}
                        placeholder="Olá {{1}}, seu pedido {{2}} está confirmado."
                        rows={4}
                        className="input-dark w-full resize-none"
                      />
                      <p className="text-xs text-dark-text-secondary mt-1">Use {'{{1}}'}, {'{{2}}'} etc. para variáveis.</p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-dark-text mb-1.5">
                        Footer <span className="text-dark-text-secondary text-xs">(opcional)</span>
                      </label>
                      <input
                        type="text"
                        value={createForm.footerText}
                        onChange={(e) => setCreateForm({ ...createForm, footerText: e.target.value })}
                        placeholder="Texto do rodapé"
                        className="input-dark w-full"
                      />
                    </div>
                  </div>

                  <div
                    className="flex justify-end gap-2 mt-6 pt-4"
                    style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
                  >
                    <button
                      onClick={() => setShowCreate(false)}
                      className="btn-dark-ghost px-4 py-2 text-sm"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={handleCreate}
                      disabled={actionLoading}
                      className="btn-dark-primary px-4 py-2 text-sm font-medium disabled:opacity-50"
                    >
                      {actionLoading ? 'Enviando...' : 'Criar & Submeter à Meta'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ══════════ Modal: Detalhes ══════════ */}
          {showDetail && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
              <div className="dark-card w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
                <div className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg font-bold text-dark-text">{showDetail.name}</h2>
                    <button onClick={() => setShowDetail(null)}
                      className="w-8 h-8 rounded-bento-sm flex items-center justify-center hover:bg-teal-400/[0.06] transition-colors"
                      aria-label="Fechar detalhes">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2"><path d="M18 6l-12 12M6 6l12 12" /></svg>
                    </button>
                  </div>

                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {renderStatusBadge(showDetail.status)}
                      <span className="badge-navy text-xs">
                        {CATEGORY_LABEL[showDetail.category]}
                      </span>
                      {renderQualityBadge(showDetail.qualityScore)}
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <span className="text-dark-text-secondary">Idioma:</span>
                        <span className="ml-2 font-medium text-dark-text">{showDetail.language}</span>
                      </div>
                      <div>
                        <span className="text-dark-text-secondary">Meta ID:</span>
                        <span className="ml-2 font-mono text-xs text-dark-text-secondary">{showDetail.waTemplateId ?? '—'}</span>
                      </div>
                      <div>
                        <span className="text-dark-text-secondary">Conta:</span>
                        <span className="ml-2 text-dark-text">{showDetail.whatsappAccount?.displayPhone ?? '—'}</span>
                      </div>
                      <div>
                        <span className="text-dark-text-secondary">Última sync:</span>
                        <span className="ml-2 text-dark-text">
                          {showDetail.lastSyncedAt ? new Date(showDetail.lastSyncedAt).toLocaleString('pt-BR') : '—'}
                        </span>
                      </div>
                    </div>

                    {showDetail.rejectedReason && (
                      <div
                        className="p-3 rounded-bento-sm"
                        style={{
                          background: 'rgba(20,184,166,0.06)',
                          border: '1px solid rgba(20,184,166,0.12)',
                        }}
                      >
                        <p className="text-xs font-medium text-teal-400 mb-1">Motivo da rejeição:</p>
                        <p className="text-sm text-teal-400/80">{showDetail.rejectedReason}</p>
                      </div>
                    )}

                    <div>
                      <p className="text-sm font-medium text-dark-text mb-2">Componentes:</p>
                      {renderComponents(showDetail.components ?? [])}
                    </div>

                    <div
                      className="text-xs text-dark-text-secondary pt-3 space-y-1"
                      style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
                    >
                      <p>Criado: {new Date(showDetail.createdAt).toLocaleString('pt-BR')}</p>
                      <p>Atualizado: {new Date(showDetail.updatedAt).toLocaleString('pt-BR')}</p>
                    </div>
                  </div>

                  <div className="flex justify-end mt-4">
                    <button
                      onClick={() => setShowDetail(null)}
                      className="btn-dark-ghost px-4 py-2 text-sm"
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ══════════ Modal: Excluir ══════════ */}
          {showDelete && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
              <div className="dark-card w-full max-w-md mx-4">
                <div className="p-6">
                  <h2 className="text-lg font-bold text-dark-text mb-2">Excluir Template</h2>
                  <p className="text-sm text-dark-text-secondary mb-2">
                    Tem certeza que deseja excluir <strong className="text-dark-text">{showDelete.name}</strong> ({showDelete.language})?
                  </p>
                  <div
                    className="rounded-bento-sm px-4 py-3 text-sm mb-4"
                    style={{
                      background: 'rgba(20,184,166,0.06)',
                      border: '1px solid rgba(20,184,166,0.12)',
                    }}
                  >
                    <p className="font-medium text-teal-400">Atenção:</p>
                    <p className="text-teal-400/80 text-xs mt-0.5">O template será removido da Meta API e marcado como desativado localmente (soft delete — LGPD). Todas as variantes de idioma com o mesmo nome serão afetadas na Meta.</p>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => setShowDelete(null)}
                      className="btn-dark-ghost px-4 py-2 text-sm"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={handleDelete}
                      disabled={actionLoading}
                      className="px-4 py-2 text-sm font-medium rounded-bento-sm text-white transition-all disabled:opacity-40"
                      style={{
                        background: actionLoading ? '#aaa' : 'linear-gradient(145deg, #0D9488 0%, #14B8A6 50%, #0F766E 100%)',
                        boxShadow: actionLoading ? 'none' : '0 4px 12px rgba(20,184,166,0.25), inset 0 1px 0 rgba(255,255,255,0.15)',
                      }}
                    >
                      {actionLoading ? 'Excluindo...' : 'Excluir Template'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </>
  );
}
