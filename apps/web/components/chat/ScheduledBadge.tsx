/**
 * ScheduledBadge — Indicador de mensagens agendadas dentro de uma conversa.
 *
 * Exibe:
 * - Badge compacto com contagem de mensagens pendentes
 * - Painel expansível com lista das mensagens agendadas
 * - Horário programado e tipo de cada mensagem
 * - Ações: reagendar, cancelar
 *
 * Props:
 * - conversationId: ID da conversa para buscar agendamentos
 * - onReschedule: callback para abrir modal de reagendamento
 * - onCancel: callback para cancelar agendamento
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { api } from '../../lib/api';

interface ScheduledMessage {
  id: string;
  scheduledAt: string;
  status: string;
  type: string;
  content: Record<string, unknown>;
  contactWaId: string;
  createdBy?: { id: string; name: string } | null;
}

interface ScheduledBadgeProps {
  conversationId: string;
}

function formatScheduledTime(isoDate: string): string {
  const date = new Date(isoDate);
  const now = new Date();
  const diffMs = date.getTime() - now.getTime();
  const diffMin = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMs / 3600000);

  // Relativo se < 24h
  if (diffMin < 60) return `em ${diffMin}min`;
  if (diffHours < 24) return `em ${diffHours}h`;

  // Absoluto se > 24h
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getMessagePreview(msg: ScheduledMessage): string {
  const c = msg.content as Record<string, string>;
  switch (msg.type) {
    case 'TEXT':
      return c.text?.substring(0, 50) ?? '';
    case 'IMAGE':
      return c.caption ?? 'Imagem';
    case 'TEMPLATE':
      return `${c.templateName ?? 'Template'}`;
    default:
      return `[${msg.type}]`;
  }
}

export default function ScheduledBadge({ conversationId }: ScheduledBadgeProps) {
  const [scheduled, setScheduled] = useState<ScheduledMessage[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState<string | null>(null);

  const fetchScheduled = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get<{ items: ScheduledMessage[]; total: number }>(
        `/scheduled-messages/conversation/${conversationId}`,
      );
      setScheduled(res.data.items ?? []);
    } catch (err) {
      console.error('Erro ao buscar agendamentos:', err);
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    fetchScheduled();
    // Atualizar a cada 60s
    const interval = setInterval(fetchScheduled, 60000);
    return () => clearInterval(interval);
  }, [fetchScheduled]);

  async function handleCancel(id: string) {
    if (cancelling) return;
    setCancelling(id);
    try {
      await api.delete(`/scheduled-messages/${id}`);
      setScheduled((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      console.error('Erro ao cancelar:', err);
    } finally {
      setCancelling(null);
    }
  }

  if (scheduled.length === 0) return null;

  return (
    <div className="mx-4 my-2">
      {/* Badge compacto */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 px-3 py-2 rounded-bento-sm text-sm text-dark-text w-full transition-all"
        style={{
          background: 'rgba(255,255,255,0.03)',
          boxShadow: '0 1px 3px rgba(255,255,255,0.06), inset 0 1px 0 rgba(255,255,255,0.05)',
          border: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span className="font-medium">
          {scheduled.length} mensagem{scheduled.length > 1 ? 'ns' : ''} agendada{scheduled.length > 1 ? 's' : ''}
        </span>
        <span className="ml-auto text-xs text-dark-text-secondary">
          Próxima: {formatScheduledTime(scheduled[0].scheduledAt)}
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`flex-shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {/* Painel expandido */}
      {expanded && (
        <div
          className="mt-1.5 rounded-bento-sm overflow-hidden"
          style={{
            background: 'rgba(30,41,59,0.97)',
            boxShadow: '0 4px 16px rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          {scheduled.map((msg, idx) => (
            <div
              key={msg.id}
              className={`flex items-center gap-3 px-3 py-2 ${
                idx > 0 ? '' : ''
              }`}
              style={
                idx > 0
                  ? { borderTop: '1px solid rgba(255,255,255,0.04)' }
                  : undefined
              }
            >
              {/* Ícone tipo */}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-dark-text-secondary flex-shrink-0">
                {msg.type === 'TEXT' && <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />}
                {msg.type === 'IMAGE' && <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />}
                {msg.type === 'TEMPLATE' && <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />}
                {msg.type !== 'TEXT' && msg.type !== 'IMAGE' && msg.type !== 'TEMPLATE' && <circle cx="12" cy="12" r="10" />}
              </svg>

              {/* Conteúdo */}
              <div className="flex-1 min-w-0">
                <p className="text-sm text-dark-text truncate">
                  {getMessagePreview(msg)}
                </p>
                <p className="text-xs text-dark-text-secondary">
                  {formatScheduledTime(msg.scheduledAt)}
                  {msg.createdBy && ` • por ${msg.createdBy.name}`}
                </p>
              </div>

              {/* Ações */}
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleCancel(msg.id)}
                  disabled={cancelling === msg.id}
                  className="px-2 py-1 text-xs text-teal-400 rounded-bento-sm transition-colors
                             disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                  style={
                    cancelling !== msg.id
                      ? { background: 'rgba(20,184,166,0.04)' }
                      : undefined
                  }
                  onMouseEnter={(e) => {
                    if (cancelling !== msg.id) {
                      (e.target as HTMLElement).style.background = 'rgba(20,184,166,0.06)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (cancelling !== msg.id) {
                      (e.target as HTMLElement).style.background = 'rgba(20,184,166,0.04)';
                    }
                  }}
                  title="Cancelar agendamento"
                >
                  {cancelling === msg.id ? (
                    <span>...</span>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          ))}

          {/* Link para central */}
          <div
            className="px-3 py-2"
            style={{
              background: 'rgba(255,255,255,0.02)',
              borderTop: '1px solid rgba(255,255,255,0.04)',
            }}
          >
            <a
              href="/scheduling"
              className="text-xs text-teal-400 hover:text-teal-400/80 font-medium"
            >
              Ver central de agendamentos →
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
