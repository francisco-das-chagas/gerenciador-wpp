/**
 * TransferModal — Modal para transferir conversa a outro atendente.
 *
 * Busca GET /conversations/agents e exibe lista para seleção.
 * Chama PATCH /conversations/:id/assign ao confirmar.
 *
 * Dark Premium Theme design with glass effects and tactile elements.
 */
'use client';

import { useState, useEffect } from 'react';
import { api } from '../../lib/api';

interface Agent {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface TransferModalProps {
  conversationId: string;
  currentAssignedTo: string | null;
  onClose: () => void;
  onTransferred: (agentName: string) => void;
}

export default function TransferModal({
  conversationId,
  currentAssignedTo,
  onClose,
  onTransferred,
}: TransferModalProps) {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [transferring, setTransferring] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchAgents() {
      try {
        const res = await api.get<{ agents: Agent[] }>('/conversations/agents');
        setAgents(res.data.agents ?? []);
      } catch {
        setError('Erro ao carregar atendentes');
      } finally {
        setLoading(false);
      }
    }
    fetchAgents();
  }, []);

  const filtered = agents.filter((a) => {
    if (a.id === currentAssignedTo) return false;
    const q = search.toLowerCase();
    return a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q);
  });

  async function handleTransfer() {
    if (!selectedId) return;
    setTransferring(true);
    setError('');
    try {
      await api.patch(`/conversations/${conversationId}/assign`, {
        assignedTo: selectedId,
      });
      const agent = agents.find((a) => a.id === selectedId);
      onTransferred(agent?.name ?? 'Atendente');
    } catch {
      setError('Erro ao transferir conversa');
    } finally {
      setTransferring(false);
    }
  }

  async function handleUnassign() {
    setTransferring(true);
    setError('');
    try {
      await api.patch(`/conversations/${conversationId}/assign`, {
        assignedTo: null,
      });
      onTransferred('Nenhum (fila geral)');
    } catch {
      setError('Erro ao remover atribuição');
    } finally {
      setTransferring(false);
    }
  }

  const roleLabel: Record<string, string> = {
    OWNER: 'Dono',
    ADMIN: 'Admin',
    MEMBER: 'Membro',
  };

  return (
    <div
      className="fixed inset-0 bg-black/20 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[80vh] flex flex-col rounded-[20px] overflow-hidden"
        style={{
          background: 'rgba(30,41,59,0.97)',
          backdropFilter: 'blur(20px) saturate(180%)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.18), 0 8px 24px rgba(255,255,255,0.08)',
          border: '1px solid rgba(255,255,255,0.06)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
        >
          <div>
            <h2 className="text-lg font-semibold text-[#E2E8F0]">Transferir conversa</h2>
            <p className="text-sm text-[#5A6A80]">Selecione o atendente de destino</p>
          </div>
          <button
            onClick={onClose}
            className="knob w-8 h-8 flex items-center justify-center transition-all active:scale-95"
            style={{
              background: 'rgba(255,255,255,0.04)',
              color: '#5A6A80',
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-3">
          <div
            className="flex items-center gap-2 rounded-[12px] px-3 py-2"
            style={{
              background: 'rgba(255,255,255,0.03)',
              boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.06)',
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="text-[#5A6A80]"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar atendente..."
              className="flex-1 text-sm bg-transparent outline-none text-[#E2E8F0] placeholder:text-[#5A6A80]/60"
              autoFocus
            />
          </div>
        </div>

        {/* Unassign option */}
        {currentAssignedTo && (
          <div className="px-5 pb-2">
            <button
              onClick={handleUnassign}
              disabled={transferring}
              className="w-full text-left px-3 py-2 rounded-[12px] text-sm text-[#14B8A6] transition-all flex items-center gap-3 disabled:opacity-50 active:scale-95"
              style={{ background: 'rgba(20,184,166,0.06)' }}
            >
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
                style={{ background: 'rgba(20,184,166,0.10)' }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="text-[#14B8A6]"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M8 12h8" />
                </svg>
              </div>
              <div>
                <p className="font-medium">Remover atribuição</p>
                <p className="text-xs text-[#5A6A80]">Volta para a fila geral</p>
              </div>
            </button>
          </div>
        )}

        {/* Agent list */}
        <div className="flex-1 overflow-y-auto px-5 pb-3">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <div
                className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin"
                style={{
                  borderColor: 'rgba(20,184,166,0.2)',
                  borderTopColor: 'transparent',
                }}
              />
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-center text-sm text-[#5A6A80] py-8">
              {search ? 'Nenhum atendente encontrado' : 'Nenhum atendente disponível'}
            </p>
          ) : (
            <div className="space-y-1">
              {filtered.map((agent) => (
                <button
                  key={agent.id}
                  onClick={() => setSelectedId(agent.id === selectedId ? null : agent.id)}
                  className="w-full text-left px-3 py-2.5 rounded-[12px] text-sm transition-all flex items-center gap-3 active:scale-95"
                  style={
                    selectedId === agent.id
                      ? {
                          background: 'rgba(20,184,166,0.06)',
                          border: '1px solid rgba(20,184,166,0.18)',
                        }
                      : {
                          border: '1px solid transparent',
                        }
                  }
                  onMouseEnter={(e) => {
                    if (selectedId !== agent.id) {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.02)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (selectedId !== agent.id) {
                      e.currentTarget.style.background = 'transparent';
                    }
                  }}
                >
                  {/* Avatar */}
                  <div
                    className="knob w-9 h-9 text-sm font-semibold text-[#E2E8F0] flex-shrink-0 flex items-center justify-center"
                    style={{
                      background: 'rgba(255,255,255,0.08)',
                    }}
                  >
                    {agent.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                  </div>
                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-[#E2E8F0] truncate">{agent.name}</p>
                    <p className="text-xs text-[#5A6A80] truncate">{agent.email}</p>
                  </div>
                  {/* Role badge */}
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-medium flex-shrink-0"
                    style={
                      agent.role === 'OWNER'
                        ? {
                            background: 'rgba(20,184,166,0.15)',
                            color: '#14B8A6',
                          }
                        : agent.role === 'ADMIN'
                          ? {
                              background: 'rgba(255,255,255,0.12)',
                              color: '#E2E8F0',
                            }
                          : {
                              background: 'rgba(255,255,255,0.06)',
                              color: '#5A6A80',
                            }
                    }
                  >
                    {roleLabel[agent.role] ?? agent.role}
                  </span>
                  {/* Check icon */}
                  {selectedId === agent.id && (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="#14B8A6" className="flex-shrink-0">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Error */}
        {error && (
          <div className="px-5 pb-2">
            <p
              className="text-sm rounded-[12px] px-3 py-2 text-[#14B8A6]"
              style={{ background: 'rgba(20,184,166,0.06)' }}
            >
              {error}
            </p>
          </div>
        )}

        {/* Footer */}
        <div
          className="flex items-center justify-end gap-2 px-5 py-4"
          style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
        >
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-[#5A6A80] rounded-[12px] transition-all active:scale-95"
            style={{
              background: 'rgba(255,255,255,0.03)',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
            }}
          >
            Cancelar
          </button>
          <button
            onClick={handleTransfer}
            disabled={!selectedId || transferring}
            className="px-4 py-2 text-sm text-white rounded-[12px] transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
            style={{
              background: !selectedId || transferring
                ? 'linear-gradient(180deg, #0D9488 0%, #14B8A6 100%)'
                : 'linear-gradient(180deg, #0D9488 0%, #14B8A6 100%)',
              boxShadow: !selectedId || transferring
                ? '0 2px 8px rgba(20,184,166,0.18)'
                : '0 2px 8px rgba(20,184,166,0.25)',
            }}
            onMouseEnter={(e) => {
              if (!(!selectedId || transferring)) {
                e.currentTarget.style.boxShadow = '0 4px 16px rgba(20,184,166,0.35)';
              }
            }}
            onMouseLeave={(e) => {
              if (!(!selectedId || transferring)) {
                e.currentTarget.style.boxShadow = '0 2px 8px rgba(20,184,166,0.25)';
              }
            }}
          >
            {transferring && (
              <div
                className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"
                style={{
                  borderTopColor: 'transparent',
                }}
              />
            )}
            Transferir
          </button>
        </div>
      </div>
    </div>
  );
}
