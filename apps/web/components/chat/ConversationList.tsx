/**
 * ConversationList — Dark premium conversation list.
 *
 * Features:
 * - Tabs: Conversas (individual) | Grupos (WhatsApp)
 * - Badge de mensagens nao lidas por conversa
 * - Destaque visual para conversas com novas mensagens
 * - Filtros: status, equipe
 * - Busca por nome/numero
 * - Atualizacao real-time via WebSocket
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { api } from '../../lib/api';
import { isSocketConnected } from '../../lib/socket';
import { useSocketEvent } from '../../lib/hooks/use-socket';

interface Contact {
  id: string;
  waId: string;
  name: string | null;
  optedIn: boolean;
  metadata?: Record<string, unknown> | null;
}

interface LastMessage {
  id: string;
  type: string;
  content: Record<string, unknown>;
  direction: 'INBOUND' | 'OUTBOUND';
  status: string;
  createdAt: string;
}

interface TeamInfo {
  id: string;
  name: string;
  color: string | null;
}

interface AssignedUser {
  id: string;
  name: string;
  email: string;
}

interface Conversation {
  id: string;
  status: string;
  assignedTo: string | null;
  assignedUser: AssignedUser | null;
  isGroup: boolean;
  unreadCount: number;
  lastMessageAt: string | null;
  teamId: string | null;
  team: TeamInfo | null;
  contact: Contact;
  lastMessage: LastMessage | null;
  whatsappAccount: {
    id: string;
    displayPhone: string;
    businessName: string | null;
  };
}

interface ConversationListProps {
  selectedId: string | null;
  onSelect: (conversation: Conversation) => void;
}

const STATUS_OPTIONS = ['OPEN', 'PENDING', 'CLOSED', 'ARCHIVED'] as const;
const STATUS_LABELS: Record<string, string> = {
  OPEN: 'Abertas',
  PENDING: 'Pendentes',
  CLOSED: 'Fechadas',
  ARCHIVED: 'Arquivo',
};

const TABS = [
  { key: 'individual', label: 'Conversas' },
  { key: 'group', label: 'Grupos' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

export default function ConversationList({
  selectedId,
  onSelect,
}: ConversationListProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('OPEN');
  const [activeTab, setActiveTab] = useState<TabKey>('individual');
  const [teamFilter, setTeamFilter] = useState<string>('');
  const [teams, setTeams] = useState<TeamInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [recentlyUpdated, setRecentlyUpdated] = useState<Set<string>>(new Set());

  useEffect(() => {
    api
      .get<{ items: TeamInfo[] }>('/teams')
      .then((res) => setTeams(res.data.items ?? res.data as unknown as TeamInfo[]))
      .catch(() => {});
  }, []);

  const fetchConversations = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      params.set('isGroup', activeTab === 'group' ? 'true' : 'false');
      if (teamFilter) params.set('teamId', teamFilter);
      params.set('limit', '50');

      const res = await api.get<{ items: Conversation[] }>(
        `/conversations?${params.toString()}`,
      );
      setConversations(res.data.items);
    } catch (err) {
      console.error('Erro ao carregar conversas:', err);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, activeTab, teamFilter]);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isSocketConnected()) {
        fetchConversations();
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchConversations]);

  useSocketEvent('conversation_update', (data?: { conversationId?: string }) => {
    if (data?.conversationId) {
      setRecentlyUpdated((prev) => new Set(prev).add(data.conversationId!));
      setTimeout(() => {
        setRecentlyUpdated((prev) => {
          const next = new Set(prev);
          next.delete(data.conversationId!);
          return next;
        });
      }, 3000);
    }
    fetchConversations();
  });

  function handleSelect(conv: Conversation) {
    if (conv.unreadCount > 0) {
      api.patch(`/conversations/${conv.id}/read`, {}).catch(() => {});
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, unreadCount: 0 } : c)),
      );
    }
    setRecentlyUpdated((prev) => {
      const next = new Set(prev);
      next.delete(conv.id);
      return next;
    });
    onSelect(conv);
  }

  function getMessagePreview(msg: LastMessage | null): string {
    if (!msg) return 'Sem mensagens';
    const content = msg.content as Record<string, string>;
    const senderPrefix = content.senderName ? `${content.senderName}: ` : '';
    switch (msg.type) {
      case 'TEXT': return senderPrefix + (content.text ?? '');
      case 'IMAGE': return senderPrefix + 'Imagem';
      case 'VIDEO': return senderPrefix + 'Video';
      case 'AUDIO': return senderPrefix + 'Audio';
      case 'DOCUMENT': return senderPrefix + 'Documento';
      case 'TEMPLATE': return senderPrefix + 'Template';
      default: return senderPrefix + msg.type;
    }
  }

  function formatTime(dateStr: string | null): string {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) {
      return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }

  return (
    <div className="flex flex-col h-full dark-card-static rounded-none rounded-l-2xl">
      {/* ── Header with title + new chat button ── */}
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-dark-text">Chat</h2>
          <span className="badge-teal text-[10px]">
            {conversations.filter(c => c.unreadCount > 0).length} New
          </span>
        </div>
        <button
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-white transition-all"
          style={{
            background: 'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)',
            boxShadow: '0 2px 8px rgba(20, 184, 166, 0.25)',
          }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span className="hidden sm:inline">New Chat</span>
        </button>
      </div>

      {/* ── TABS ── */}
      <div className="flex px-3 pb-0 gap-1">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 py-2 text-sm font-medium text-center transition-all duration-200 rounded-xl
              ${activeTab === tab.key
                ? 'text-teal-400 bg-teal-400/[0.08]'
                : 'text-dark-text-secondary hover:text-dark-text hover:bg-white/[0.04]'
              }`}
          >
            <span className="flex items-center justify-center gap-1.5">
              {tab.key === 'group' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="flex-shrink-0 opacity-60">
                  <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>
                </svg>
              )}
              {tab.key === 'individual' && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="flex-shrink-0 opacity-60">
                  <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
                </svg>
              )}
              {tab.label}
            </span>
          </button>
        ))}
      </div>

      {/* ── FILTERS ── */}
      <div className="px-3 pt-3 pb-2 space-y-2.5">
        {/* Search */}
        <div className="relative">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2"
               className="absolute left-3 top-1/2 -translate-y-1/2">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="text"
            placeholder="Search chat..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-dark pl-9"
          />
        </div>

        {/* Status pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {STATUS_OPTIONS.map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(statusFilter === status ? '' : status)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200
                ${statusFilter === status
                  ? 'text-teal-400 bg-teal-400/[0.12] border border-teal-400/20'
                  : 'text-dark-text-muted bg-white/[0.03] border border-transparent hover:text-dark-text-secondary'
                }`}
            >
              {STATUS_LABELS[status] ?? status}
            </button>
          ))}

          {teams.length > 0 && (
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl text-xs bg-dark-bg-input text-dark-text-secondary
                         border border-white/[0.06] focus:outline-none focus:ring-2 focus:ring-teal-400/20"
            >
              <option value="">Todas equipes</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* ── LIST ── */}
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-5 h-5 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-dark-text-muted">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="mb-2 opacity-30">
              <path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <span className="text-sm">Nenhuma conversa encontrada</span>
          </div>
        ) : (
          conversations.map((conv) => {
            const hasUnread = conv.unreadCount > 0;
            const isRecent = recentlyUpdated.has(conv.id);
            const isSelected = selectedId === conv.id;

            return (
              <button
                key={conv.id}
                onClick={() => handleSelect(conv)}
                className={`w-full text-left px-3 py-3 rounded-xl mb-0.5 transition-all duration-200
                  ${isSelected
                    ? 'bg-teal-400/[0.08] border border-teal-400/[0.15]'
                    : isRecent
                      ? 'bg-teal-400/[0.04] hover:bg-white/[0.04]'
                      : 'hover:bg-white/[0.04] border border-transparent'
                  }`}
              >
                <div className="flex items-start gap-3">
                  {/* Avatar */}
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
                    style={isSelected
                      ? {
                          background: 'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)',
                          color: '#ffffff',
                          boxShadow: '0 2px 8px rgba(20, 184, 166, 0.3)',
                        }
                      : {
                          background: 'rgba(255, 255, 255, 0.06)',
                          color: 'var(--text-secondary)',
                          border: '1px solid rgba(255, 255, 255, 0.06)',
                        }
                    }
                  >
                    {conv.isGroup ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>
                      </svg>
                    ) : (
                      <span className="text-xs font-semibold">
                        {(conv.contact.name || conv.contact.waId)
                          .split(' ')
                          .map((w) => w[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()}
                      </span>
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <p className={`truncate text-sm ${hasUnread ? 'font-semibold text-dark-text' : 'font-medium text-dark-text/80'}`}>
                        {conv.contact.name ?? conv.contact.waId}
                      </p>
                      <span className={`text-[11px] flex-shrink-0 ml-2 tabular-nums ${hasUnread ? 'text-teal-400 font-semibold' : 'text-dark-text-muted'}`}>
                        {formatTime(conv.lastMessage?.createdAt ?? conv.lastMessageAt)}
                      </span>
                    </div>

                    <div className="flex justify-between items-center mt-0.5">
                      <p className={`text-[13px] truncate ${hasUnread ? 'text-dark-text-secondary font-medium' : 'text-dark-text-muted'}`}>
                        {conv.lastMessage?.direction === 'OUTBOUND' && (
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={hasUnread ? '#14B8A6' : '#5A6A80'}
                               strokeWidth="2" className="inline-block mr-0.5 -mt-0.5 opacity-50">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                        {getMessagePreview(conv.lastMessage)}
                      </p>

                      {/* Unread badge */}
                      {hasUnread && (
                        <span
                          className="ml-2 min-w-[20px] h-5 px-1.5 rounded-full text-white
                                     text-[11px] font-bold flex items-center justify-center flex-shrink-0"
                          style={{
                            background: 'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)',
                            boxShadow: '0 2px 6px rgba(20, 184, 166, 0.3)',
                          }}
                        >
                          {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                        </span>
                      )}
                    </div>

                    {/* Team badge */}
                    {conv.team && (
                      <div className="mt-1.5">
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[11px] text-dark-text-secondary"
                          style={{ backgroundColor: `${conv.team.color}15`, border: `1px solid ${conv.team.color}20` }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: conv.team.color ?? '#5A6A80' }}
                          />
                          {conv.team.name}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
