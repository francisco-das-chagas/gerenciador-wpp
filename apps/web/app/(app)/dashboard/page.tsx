/**
 * Dashboard — Dark premium KPI panel.
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '../../../lib/auth/auth-context';
import api from '../../../lib/api';

/* ── Types ── */
interface ConversationStats {
  total: number;
  byStatus: { open: number; closed: number; pending: number; archived: number };
  unassigned: number;
}

interface TemplateStats {
  total: number;
  byStatus: Record<string, number>;
  byCategory: Record<string, number>;
}

interface ScheduledStats {
  total: number;
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  cancelled: number;
  nextScheduled: { id: string; scheduledAt: string; contactWaId: string; type: string } | null;
}

interface AuditStats {
  total: number;
  last24h: number;
  last7d: number;
  retentionDays: number;
  topActions: Array<{ action: string; count: number }>;
}

/* ── Helpers ── */
const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };
function hasRole(r: string, min: string): boolean {
  return (ROLE_LEVEL[r] ?? 0) >= (ROLE_LEVEL[min] ?? 0);
}

function formatNumber(n: number): string {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

function relativeTime(isoDate: string): string {
  const diff = new Date(isoDate).getTime() - Date.now();
  const mins = Math.round(diff / 60000);
  if (mins < 0) return 'Atrasado';
  if (mins < 60) return `Em ${mins}min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Em ${hours}h`;
  return `Em ${Math.round(hours / 24)}d`;
}

const ACTION_LABELS: Record<string, string> = {
  'message.send': 'Mensagens enviadas',
  'message.receive': 'Mensagens recebidas',
  'conversation.close': 'Conversas encerradas',
  'conversation.open': 'Conversas abertas',
  'contact.create': 'Contatos criados',
  'contact.update': 'Contatos atualizados',
  'contact.import': 'Contatos importados',
  'template.create': 'Templates criados',
  'template.sync': 'Sincronizacoes Meta',
  'user.login': 'Logins realizados',
  'user.register': 'Registros de usuario',
  'scheduled_message.create': 'Agendamentos criados',
};

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action.replace(/[._]/g, ' ');
}

/* ── Page Component ── */
export default function DashboardPage() {
  const { user } = useAuth();
  const isAdmin = user ? hasRole(user.role, 'ADMIN') : false;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [convStats, setConvStats] = useState<ConversationStats | null>(null);
  const [tmplStats, setTmplStats] = useState<TemplateStats | null>(null);
  const [schedStats, setSchedStats] = useState<ScheduledStats | null>(null);
  const [auditStats, setAuditStats] = useState<AuditStats | null>(null);
  const [accountCount, setAccountCount] = useState(0);
  const [contactCount, setContactCount] = useState(0);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const requests: Promise<any>[] = [
        api.get<any>('/conversations/stats').then((r) => setConvStats(r.data)),
        api.get<any>('/templates/stats').then((r) => setTmplStats(r.data)),
        api.get<any>('/scheduled-messages/stats').then((r) => setSchedStats(r.data)),
        api.get<any>('/whatsapp/accounts').then((r) => {
          const accs = Array.isArray(r.data) ? r.data : [];
          setAccountCount(accs.filter((a: { isActive: boolean }) => a.isActive).length);
        }),
        api.get<any>('/contacts?limit=1').then((r) => {
          setContactCount((r as any).meta?.total ?? 0);
        }),
      ];

      if (isAdmin) {
        requests.push(
          api.get<any>('/audit-logs/stats').then((r) => setAuditStats(r.data)),
        );
      }

      await Promise.allSettled(requests);
      setError('');
    } catch {
      setError('Erro ao carregar dados do dashboard.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  /* ── Computed ── */
  const convOpen = convStats?.byStatus?.open ?? 0;
  const convPending = convStats?.byStatus?.pending ?? 0;
  const convUnassigned = convStats?.unassigned ?? 0;
  const tmplApproved = tmplStats?.byStatus?.APPROVED ?? 0;
  const tmplTotal = tmplStats?.total ?? 0;
  const schedPending = schedStats?.pending ?? 0;
  const schedSent = schedStats?.sent ?? 0;
  const schedFailed = schedStats?.failed ?? 0;

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto bg-dark-bg-elevated">
        <div className="max-w-7xl mx-auto px-4 py-5 space-y-4">

          {/* ── Header ── */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-dark-text tracking-tight">Dashboard</h1>
              <p className="text-sm text-dark-text-secondary mt-0.5">
                Visao geral — {(user as any)?.organizationName ?? 'Organizacao'}
              </p>
            </div>
            <button
              onClick={fetchAll}
              disabled={loading}
              className="knob w-10 h-10 disabled:opacity-50"
              title="Atualizar"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={loading ? 'animate-spin' : ''}>
                <path d="M23 4v6h-6M1 20v-6h6" />
                <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
              </svg>
            </button>
          </div>

          {error && (
            <div className="dark-card-static p-3 flex items-center justify-between"
                 style={{ background: 'rgba(239, 68, 68, 0.06)', border: '1px solid rgba(239, 68, 68, 0.15)' }}>
              <span className="text-sm text-red-400">{error}</span>
              <button onClick={() => setError('')} className="knob w-7 h-7 text-red-400">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}

          {/* ── KPI Row ── */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Conversas Abertas', value: convOpen, accent: false },
              { label: 'Pendentes', value: convPending, accent: true },
              { label: 'Nao Atribuidas', value: convUnassigned, accent: true },
              { label: 'Contatos', value: contactCount, accent: false },
              { label: 'Contas WA', value: accountCount, accent: false },
              { label: 'Templates', value: tmplApproved, accent: false, subtitle: `de ${tmplTotal}` },
            ].map((kpi, i) => (
              <div
                key={kpi.label}
                className="dark-card p-4 opacity-0 animate-bento-in"
                style={{ animationDelay: `${i * 0.05}s` }}
              >
                <p className="text-[11px] text-dark-text-secondary uppercase font-semibold tracking-wider truncate mb-2">
                  {kpi.label}
                </p>
                <p className={`text-2xl font-bold ${kpi.accent ? 'text-teal-400' : 'text-dark-text'}`}>
                  {formatNumber(kpi.value)}
                  {kpi.subtitle && (
                    <span className="text-xs font-normal text-dark-text-muted ml-1.5">{kpi.subtitle}</span>
                  )}
                </p>
              </div>
            ))}
          </div>

          {/* ── Main Grid — 2 col ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

            {/* ── Conversations by Status ── */}
            <div className="dark-card-static p-5">
              <h2 className="bento-header mb-4">Conversas por Status</h2>
              {convStats ? (
                <div className="space-y-3">
                  {[
                    { label: 'Abertas', value: convStats.byStatus.open, color: 'bg-teal-500' },
                    { label: 'Pendentes', value: convStats.byStatus.pending, color: 'bg-teal-400' },
                    { label: 'Fechadas', value: convStats.byStatus.closed, color: 'bg-dark-text-muted' },
                    { label: 'Arquivadas', value: convStats.byStatus.archived, color: 'bg-dark-text-dim' },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center gap-3">
                      <span className="text-xs text-dark-text-secondary w-24">{item.label}</span>
                      <div className="flex-1">
                        <BarDark value={item.value} max={convStats.total || 1} color={item.color} />
                      </div>
                      <span className="text-xs font-semibold text-dark-text w-10 text-right tabular-nums">{item.value}</span>
                    </div>
                  ))}
                  <div className="divider-satin mt-3 mb-2" />
                  <p className="text-xs text-dark-text-secondary">Total: {convStats.total} conversas</p>
                </div>
              ) : (
                <LoadingPlaceholder />
              )}
            </div>

            {/* ── Scheduled Messages ── */}
            <div className="dark-card-static p-5">
              <h2 className="bento-header mb-4">Mensagens Agendadas</h2>
              {schedStats ? (
                <div className="space-y-3">
                  {[
                    { label: 'Pendentes', value: schedStats.pending, color: 'bg-teal-400' },
                    { label: 'Enviadas', value: schedStats.sent, color: 'bg-teal-500' },
                    { label: 'Falhas', value: schedStats.failed, color: 'bg-red-400' },
                    { label: 'Canceladas', value: schedStats.cancelled, color: 'bg-dark-text-muted' },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center gap-3">
                      <span className="text-xs text-dark-text-secondary w-24">{item.label}</span>
                      <div className="flex-1">
                        <BarDark value={item.value} max={schedStats.total || 1} color={item.color} />
                      </div>
                      <span className="text-xs font-semibold text-dark-text w-10 text-right tabular-nums">{item.value}</span>
                    </div>
                  ))}
                  <div className="divider-satin mt-3 mb-2" />
                  <p className="text-xs text-dark-text-secondary">Total: {schedStats.total} agendamentos</p>
                  {schedStats.nextScheduled && (
                    <div className="mt-2 p-3 rounded-xl text-xs"
                         style={{ background: 'rgba(20, 184, 166, 0.06)', border: '1px solid rgba(20, 184, 166, 0.12)' }}>
                      <span className="font-semibold text-teal-400">Proximo envio:</span>
                      <span className="ml-1.5 text-dark-text-secondary">
                        {relativeTime(schedStats.nextScheduled.scheduledAt)} — {schedStats.nextScheduled.contactWaId} ({schedStats.nextScheduled.type})
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <LoadingPlaceholder />
              )}
            </div>

            {/* ── Templates by Category ── */}
            <div className="dark-card-static p-5">
              <h2 className="bento-header mb-4">Templates por Categoria</h2>
              {tmplStats ? (
                <div className="space-y-3">
                  {[
                    { label: 'Marketing', key: 'MARKETING', color: 'bg-teal-400' },
                    { label: 'Utilidade', key: 'UTILITY', color: 'bg-teal-500' },
                    { label: 'Autenticacao', key: 'AUTHENTICATION', color: 'bg-dark-text-muted' },
                  ].map((item) => {
                    const val = tmplStats.byCategory?.[item.key] ?? 0;
                    return (
                      <div key={item.key} className="flex items-center gap-3">
                        <span className="text-xs text-dark-text-secondary w-24">{item.label}</span>
                        <div className="flex-1">
                          <BarDark value={val} max={tmplStats.total || 1} color={item.color} />
                        </div>
                        <span className="text-xs font-semibold text-dark-text w-10 text-right tabular-nums">{val}</span>
                      </div>
                    );
                  })}
                  <div className="divider-satin mt-3 mb-2" />
                  <div className="flex justify-between text-xs text-dark-text-secondary">
                    <span>Aprovados: {tmplStats.byStatus?.APPROVED ?? 0}</span>
                    <span>Pendentes: {tmplStats.byStatus?.PENDING ?? 0}</span>
                    <span>Rejeitados: {tmplStats.byStatus?.REJECTED ?? 0}</span>
                  </div>
                </div>
              ) : (
                <LoadingPlaceholder />
              )}
            </div>

            {/* ── Audit Log (ADMIN+) ── */}
            {isAdmin && (
              <div className="dark-card-static p-5">
                <h2 className="bento-header mb-4">
                  Atividade do Sistema
                  <span className="badge-teal ml-2 text-[10px]">ADMIN</span>
                </h2>
                {auditStats ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      {[
                        { label: 'Ultimas 24h', value: formatNumber(auditStats.last24h) },
                        { label: 'Ultimos 7d', value: formatNumber(auditStats.last7d) },
                        { label: 'Retencao', value: `${auditStats.retentionDays}d` },
                      ].map((stat) => (
                        <div key={stat.label} className="text-center p-3 rounded-xl"
                             style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--border)' }}>
                          <p className="text-lg font-bold text-dark-text">{stat.value}</p>
                          <p className="text-[10px] text-dark-text-secondary uppercase tracking-wide">{stat.label}</p>
                        </div>
                      ))}
                    </div>

                    {auditStats.topActions.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold text-dark-text-secondary uppercase tracking-wider mb-2">Top Acoes (7d)</p>
                        <div className="space-y-1.5">
                          {auditStats.topActions.slice(0, 5).map((a) => (
                            <div key={a.action} className="flex items-center gap-2">
                              <span className="text-xs text-dark-text-secondary flex-1 truncate">{actionLabel(a.action)}</span>
                              <span className="text-xs font-semibold text-dark-text tabular-nums">{a.count}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <LoadingPlaceholder />
                )}
              </div>
            )}
          </div>

          {/* ── Quick Actions ── */}
          <div className="dark-card-static p-5">
            <h2 className="bento-header mb-3">Acoes Rapidas</h2>
            <div className="flex flex-wrap gap-2">
              <Link href="/chat" className="btn-dark-primary">
                Ir para Conversas
              </Link>
              <Link href="/contacts" className="btn-dark-ghost border border-white/[0.06]">
                Gerenciar Contatos
              </Link>
              <Link href="/templates" className="btn-dark-ghost border border-white/[0.06]">
                Ver Templates
              </Link>
              <Link href="/scheduling" className="btn-dark-ghost border border-white/[0.06]">
                Agendar Mensagem
              </Link>
              {isAdmin && (
                <Link href="/settings/whatsapp-accounts" className="btn-dark-ghost border border-white/[0.06]">
                  Configurar Contas WA
                </Link>
              )}
            </div>
          </div>

        </div>
      </div>
    </>
  );
}

/* ── Subcomponents ── */
function BarDark({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="w-full rounded-full h-2 overflow-hidden"
         style={{ background: 'rgba(255, 255, 255, 0.04)', boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.2)' }}>
      <div
        className={`h-2 rounded-full ${color} transition-all duration-500`}
        style={{
          width: `${pct}%`,
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
        }}
      />
    </div>
  );
}

function LoadingPlaceholder() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="w-5 h-5 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
