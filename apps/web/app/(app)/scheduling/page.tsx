/**
 * /scheduling — Central de Agendamentos.
 *
 * Dashboard com:
 * - KPIs (total, pendentes, enviadas, falhas, canceladas)
 * - Tabela com filtros (status, conta, período, contato)
 * - Ações: visualizar, reagendar, cancelar
 * - Paginação
 *
 * Integra com:
 * - GET /scheduled-messages (listagem)
 * - GET /scheduled-messages/stats (KPIs)
 * - PATCH /scheduled-messages/:id (reagendar)
 * - DELETE /scheduled-messages/:id (cancelar)
 *
 * UI: Dark Premium Theme — Dark Premium
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { api } from '../../../lib/api';
import { ClockIcon, CloseIcon, AlertIcon, ChatIcon, CheckIcon, GridIcon, SpinnerIcon } from '../../../components/icons';
import { SATIN_HEADER, TABLE_HEADER, SATIN_FOOTER, NEO_ICON_CIRCLE, SATIN_INFO_BOX } from '../../../lib/neo-skeu-styles';

// ── Types ──────────────────────────────────

interface ScheduledMessage {
  id: string;
  scheduledAt: string;
  status: string;
  type: string;
  content: Record<string, unknown>;
  contactWaId: string;
  processedAt: string | null;
  failedReason: string | null;
  cancelledAt: string | null;
  conversationId: string | null;
  whatsappAccountId: string;
  createdAt: string;
  whatsappAccount?: { id: string; displayPhone: string; businessName: string };
  conversation?: { id: string; contact: { id: string; waId: string; name: string | null } };
  createdBy?: { id: string; name: string } | null;
}

interface Stats {
  total: number;
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  cancelled: number;
  nextScheduled: {
    id: string;
    scheduledAt: string;
    contactWaId: string;
    type: string;
  } | null;
}

interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

// ── Status helpers ──────────────────────────

const STATUS_STYLES: Record<string, { label: string; bg: string; text: string }> = {
  PENDING:    { label: 'Pendente',     bg: 'rgba(255,255,255,0.08)',  text: '#E2E8F0' },
  PROCESSING: { label: 'Processando', bg: 'rgba(180,130,50,0.10)', text: '#8B6914' },
  SENT:       { label: 'Enviada',     bg: 'rgba(34,120,74,0.10)',  text: '#22784A' },
  FAILED:     { label: 'Falhou',      bg: 'rgba(20,184,166,0.12)',  text: '#14B8A6' },
  CANCELLED:  { label: 'Cancelada',   bg: 'rgba(255,255,255,0.05)',   text: '#5A6A80' },
};

function StatusBadge({ status }: { status: string }) {
  const config = STATUS_STYLES[status] ?? { label: status, bg: 'rgba(255,255,255,0.05)', text: '#5A6A80' };
  return (
    <span
      className="px-2.5 py-0.5 rounded-full text-xs font-medium"
      style={{
        background: config.bg,
        color: config.text,
      }}
    >
      {config.label}
    </span>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getPreview(msg: ScheduledMessage): string {
  const c = msg.content as Record<string, string>;
  switch (msg.type) {
    case 'TEXT': return c.text?.substring(0, 60) ?? '';
    case 'IMAGE': return c.caption ?? 'Imagem';
    case 'TEMPLATE': return `${c.templateName ?? 'Template'}`;
    default: return `[${msg.type}]`;
  }
}

// ── Componentes ──────────────────────────

function StatsCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="dark-card px-4 py-3 flex items-center gap-3">
      <div
        className="w-9 h-9 rounded-bento-sm flex items-center justify-center flex-shrink-0"
        style={NEO_ICON_CIRCLE}
      >
        {icon}
      </div>
      <div>
        <p className="text-xs text-dark-text-secondary uppercase tracking-wide">{label}</p>
        <p className="text-2xl font-bold text-dark-text">{value}</p>
      </div>
    </div>
  );
}

// ── Página principal ──────────────────────

export default function SchedulingPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [messages, setMessages] = useState<ScheduledMessage[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);

  // Filtros
  const [statusFilter, setStatusFilter] = useState('');
  const [contactFilter, setContactFilter] = useState('');
  const [page, setPage] = useState(1);

  // Reschedule modal
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [newDate, setNewDate] = useState('');
  const [rescheduling, setRescheduling] = useState(false);

  // Cancelamento
  const [cancelling, setCancelling] = useState<string | null>(null);

  // ── Fetch Stats ──
  const fetchStats = useCallback(async () => {
    try {
      const res = await api.get<Stats>('/scheduled-messages/stats');
      setStats(res.data);
    } catch (err) {
      console.error('Erro ao buscar stats:', err);
    }
  }, []);

  // ── Fetch Messages ──
  const fetchMessages = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '20');
      if (statusFilter) params.set('status', statusFilter);
      if (contactFilter) params.set('contactWaId', contactFilter);

      const res = await api.get<{ items: ScheduledMessage[]; meta: PaginationMeta }>(
        `/scheduled-messages?${params.toString()}`,
      );
      setMessages(res.data.items ?? []);
      setMeta(res.data.meta ?? null);
    } catch (err) {
      console.error('Erro ao buscar agendamentos:', err);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, contactFilter]);

  useEffect(() => {
    fetchStats();
    fetchMessages();
  }, [fetchStats, fetchMessages]);

  // ── Handlers ──

  async function handleCancel(id: string) {
    if (cancelling) return;
    setCancelling(id);
    try {
      await api.delete(`/scheduled-messages/${id}`);
      setMessages((prev) => prev.map((m) =>
        m.id === id ? { ...m, status: 'CANCELLED' } : m,
      ));
      fetchStats();
    } catch (err) {
      console.error('Erro ao cancelar:', err);
    } finally {
      setCancelling(null);
    }
  }

  async function handleReschedule() {
    if (!rescheduleId || !newDate || rescheduling) return;
    setRescheduling(true);
    try {
      await api.patch(`/scheduled-messages/${rescheduleId}`, {
        scheduledAt: new Date(newDate).toISOString(),
      });
      setRescheduleId(null);
      setNewDate('');
      fetchMessages();
      fetchStats();
    } catch (err) {
      console.error('Erro ao reagendar:', err);
    } finally {
      setRescheduling(false);
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 bg-dark-bg-elevated overflow-y-auto">
        {/* Header — Satin gradient */}
        <div
          className="px-6 py-4"
          style={SATIN_HEADER}
        >
          <div className="flex items-center justify-between max-w-7xl mx-auto">
            <div>
              <h1 className="text-xl font-bold text-dark-text">Central de Agendamentos</h1>
              <p className="text-sm text-dark-text-secondary mt-0.5">
                Gerencie todas as mensagens agendadas da organização
              </p>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
          {/* KPIs — Bento cards */}
          {stats && (
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <StatsCard
                label="Total"
                value={stats.total}
                icon={<GridIcon stroke="#E2E8F0" />}
              />
              <StatsCard
                label="Pendentes"
                value={stats.pending}
                icon={<ClockIcon stroke="#E2E8F0" />}
              />
              <StatsCard
                label="Enviadas"
                value={stats.sent}
                icon={<CheckIcon stroke="#22784A" />}
              />
              <StatsCard
                label="Falhas"
                value={stats.failed}
                icon={<AlertIcon stroke="#14B8A6" />}
              />
              <StatsCard
                label="Canceladas"
                value={stats.cancelled}
                icon={<span className="text-dark-text-secondary"><CloseIcon /></span>}
              />
            </div>
          )}

          {/* Próximo agendamento — Satin info box */}
          {stats?.nextScheduled && (
            <div
              className="rounded-bento-sm px-4 py-3 flex items-center gap-3"
              style={SATIN_INFO_BOX}
            >
              <span className="text-dark-text flex-shrink-0"><ClockIcon /></span>
              <p className="text-sm text-dark-text">
                <strong>Próximo envio:</strong>{' '}
                {formatDate(stats.nextScheduled.scheduledAt)} para{' '}
                <code
                  className="px-1.5 py-0.5 rounded text-xs font-mono"
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                  }}
                >
                  {stats.nextScheduled.contactWaId}
                </code>
                {' '}({stats.nextScheduled.type})
              </p>
            </div>
          )}

          {/* Filtros — Bento card */}
          <div className="dark-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="input-dark text-sm"
              >
                <option value="">Todos os status</option>
                <option value="PENDING">Pendente</option>
                <option value="PROCESSING">Processando</option>
                <option value="SENT">Enviada</option>
                <option value="FAILED">Falhou</option>
                <option value="CANCELLED">Cancelada</option>
              </select>

              <input
                type="text"
                placeholder="Filtrar por número..."
                value={contactFilter}
                onChange={(e) => { setContactFilter(e.target.value); setPage(1); }}
                className="input-dark text-sm"
              />

              <button
                onClick={() => { fetchMessages(); fetchStats(); }}
                className="btn-dark-primary px-4 py-2 text-sm font-medium"
              >
                Atualizar
              </button>
            </div>
          </div>

          {/* Tabela — Bento card */}
          <div className="dark-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr style={TABLE_HEADER}>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Agendado para</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Destinatário</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Tipo</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Preview</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Conta</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dark-text/5">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <div className="w-8 h-8 border-[3px] border-teal-400 border-t-transparent rounded-full animate-spin" />
                          <span className="text-sm text-dark-text-secondary">Carregando agendamentos...</span>
                        </div>
                      </td>
                    </tr>
                  ) : messages.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <div
                            className="w-12 h-12 rounded-full flex items-center justify-center"
                            style={NEO_ICON_CIRCLE}
                          >
                            <ClockIcon />
                          </div>
                          <span className="text-sm text-dark-text-secondary">Nenhum agendamento encontrado</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    messages.map((msg) => (
                      <tr key={msg.id} className="hover:bg-teal-400/[0.02] transition-colors">
                        <td className="px-4 py-3">
                          <StatusBadge status={msg.status} />
                        </td>
                        <td className="px-4 py-3 text-dark-text whitespace-nowrap">
                          {formatDate(msg.scheduledAt)}
                        </td>
                        <td className="px-4 py-3">
                          <div>
                            <p className="text-dark-text font-medium">
                              {msg.conversation?.contact?.name ?? msg.contactWaId}
                            </p>
                            {msg.conversation?.contact?.name && (
                              <p className="text-xs text-dark-text-secondary">{msg.contactWaId}</p>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-dark-text-secondary">{msg.type}</td>
                        <td className="px-4 py-3 text-dark-text-secondary max-w-[200px] truncate">
                          {getPreview(msg)}
                        </td>
                        <td className="px-4 py-3 text-dark-text-secondary text-xs">
                          {msg.whatsappAccount?.businessName ?? msg.whatsappAccountId.substring(0, 8)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {msg.status === 'PENDING' && (
                              <>
                                <button
                                  onClick={() => {
                                    setRescheduleId(msg.id);
                                    setNewDate('');
                                  }}
                                  className="p-1.5 text-dark-text hover:bg-teal-400/[0.06] rounded-bento-sm transition-colors"
                                  title="Reagendar"
                                  aria-label="Reagendar mensagem"
                                >
                                  <ClockIcon />
                                </button>
                                <button
                                  onClick={() => handleCancel(msg.id)}
                                  disabled={cancelling === msg.id}
                                  className="p-1.5 text-teal-400 hover:bg-teal-400/[0.06] rounded-bento-sm transition-colors disabled:opacity-50"
                                  title="Cancelar"
                                  aria-label="Cancelar agendamento"
                                >
                                  {cancelling === msg.id ? (
                                    <div className="w-4 h-4 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
                                  ) : (
                                    <CloseIcon />
                                  )}
                                </button>
                              </>
                            )}
                            {msg.status === 'FAILED' && msg.failedReason && (
                              <span
                                className="p-1.5 text-teal-400 cursor-help"
                                title={msg.failedReason}
                              >
                                <AlertIcon />
                              </span>
                            )}
                            {msg.conversationId && (
                              <a
                                href={`/chat?conversation=${msg.conversationId}`}
                                className="p-1.5 text-dark-text-secondary hover:text-dark-text hover:bg-teal-400/[0.06] rounded-bento-sm transition-colors"
                                title="Ir para conversa"
                              >
                                <ChatIcon />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Paginação — Satin footer */}
            {meta && meta.totalPages > 1 && (
              <div
                className="flex items-center justify-between px-4 py-3"
                style={SATIN_FOOTER}
              >
                <p className="text-xs text-dark-text-secondary">
                  {meta.total} agendamento{meta.total !== 1 ? 's' : ''} • Página {meta.page}/{meta.totalPages}
                </p>
                <div className="flex gap-1">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={!meta.hasPrev}
                    className="btn-dark-ghost px-3 py-1 text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    ← Anterior
                  </button>
                  <button
                    onClick={() => setPage((p) => p + 1)}
                    disabled={!meta.hasNext}
                    className="btn-dark-ghost px-3 py-1 text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Próxima →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal de reagendamento — Glass satin */}
        {rescheduleId && (
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="dark-card p-6 w-full max-w-md mx-4">
              <h2 className="text-lg font-semibold text-dark-text mb-4">Reagendar Mensagem</h2>
              <label className="block text-sm text-dark-text-secondary mb-1.5">Nova data e horário</label>
              <input
                type="datetime-local"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                min={new Date().toISOString().slice(0, 16)}
                className="input-dark w-full text-sm mb-4"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => { setRescheduleId(null); setNewDate(''); }}
                  className="btn-dark-ghost px-4 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleReschedule}
                  disabled={!newDate || rescheduling}
                  className="btn-dark-primary px-4 py-2 text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {rescheduling ? (
                    <span className="flex items-center gap-2">
                      <SpinnerIcon size={14} />
                      Reagendando...
                    </span>
                  ) : (
                    'Confirmar'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
