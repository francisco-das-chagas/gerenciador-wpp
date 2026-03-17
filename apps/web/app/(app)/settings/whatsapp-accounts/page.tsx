/**
 * /settings/whatsapp-accounts — CRUD de Contas WhatsApp Business.
 *
 * Features:
 * - Listagem com status, provider (META/ZAPI), phone, businessName
 * - Modal de criação com seleção de provider e campos condicionais
 * - Modal de edição com campos Z-API (instanceId, clientToken)
 * - Exclusão (soft delete) com confirmação
 * - Proteção: ADMIN+ para criar/editar, OWNER para excluir
 *
 * Endpoints:
 * - GET    /whatsapp/accounts      (VIEWER+)
 * - POST   /whatsapp/accounts      (ADMIN+)
 * - PATCH  /whatsapp/accounts/:id  (ADMIN+)
 * - DELETE /whatsapp/accounts/:id  (OWNER)
 * - GET    /whatsapp/accounts/:id/status (VIEWER+)
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { api } from '../../../../lib/api';
import { useAuth } from '../../../../lib/auth/auth-context';

// ── Types ──────────────────────────────────

type WhatsAppProvider = 'META' | 'ZAPI';

interface WhatsAppAccount {
  id: string;
  provider: WhatsAppProvider;
  phoneNumberId: string;
  displayPhone: string;
  businessName: string | null;
  wabaId: string | null;
  instanceId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

interface CreateFormData {
  provider: WhatsAppProvider;
  phoneNumberId: string;
  displayPhone: string;
  businessName: string;
  accessToken: string;
  wabaId: string;
  instanceId: string;
  clientToken: string;
}

interface EditFormData {
  displayPhone: string;
  businessName: string;
  accessToken: string;
  wabaId: string;
  instanceId: string;
  clientToken: string;
  isActive: boolean;
}

// ── Role helpers ──────────────────────────

const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

function hasRole(userRole: string, minRole: string): boolean {
  return (ROLE_LEVEL[userRole] ?? 0) >= (ROLE_LEVEL[minRole] ?? 0);
}

// ── Componentes auxiliares ──────────────────

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
        active ? 'bg-teal-400/10 text-dark-text' : 'bg-dark-bg-elevated text-dark-text-muted'
      }`}
    >
      {active ? 'Ativa' : 'Inativa'}
    </span>
  );
}

function ProviderBadge({ provider }: { provider: WhatsAppProvider }) {
  const styles = provider === 'META'
    ? 'bg-blue-500/10 text-blue-400'
    : 'bg-purple-500/10 text-purple-400';
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${styles}`}>
      {provider === 'META' ? 'Meta API' : 'Z-API'}
    </span>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

const EMPTY_CREATE: CreateFormData = {
  provider: 'ZAPI',
  phoneNumberId: '',
  displayPhone: '',
  businessName: '',
  accessToken: '',
  wabaId: '',
  instanceId: '',
  clientToken: '',
};

const EMPTY_EDIT: EditFormData = {
  displayPhone: '',
  businessName: '',
  accessToken: '',
  wabaId: '',
  instanceId: '',
  clientToken: '',
  isActive: true,
};

// ── Página principal ──────────────────────

export default function WhatsAppAccountsPage() {
  const { user } = useAuth();
  const isAdmin = user ? hasRole(user.role, 'ADMIN') : false;
  const isOwner = user ? hasRole(user.role, 'OWNER') : false;

  const [accounts, setAccounts] = useState<WhatsAppAccount[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  // Modal states
  const [showCreate, setShowCreate] = useState(false);
  const [editAccount, setEditAccount] = useState<WhatsAppAccount | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<WhatsAppAccount | null>(null);

  // Create form
  const [createForm, setCreateForm] = useState<CreateFormData>({ ...EMPTY_CREATE });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Edit form
  const [editForm, setEditForm] = useState<EditFormData>({ ...EMPTY_EDIT });
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState('');

  // Delete
  const [deleting, setDeleting] = useState(false);

  // Fetch error
  const [fetchError, setFetchError] = useState('');

  // ── Fetch ──
  const fetchAccounts = useCallback(async () => {
    try {
      setLoading(true);
      setFetchError('');
      const res = await api.get<{ items: WhatsAppAccount[]; meta: PaginationMeta }>(
        `/whatsapp/accounts?page=${page}&limit=20`,
      );
      setAccounts(res.data.items ?? []);
      setMeta(res.data.meta ?? null);
    } catch (err) {
      console.error('Erro ao buscar contas:', err);
      const msg = err instanceof Error ? err.message : 'Erro ao carregar contas.';
      setFetchError(msg);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { fetchAccounts(); }, [fetchAccounts]);

  // ── Helpers ──
  const isMeta = createForm.provider === 'META';
  const isZapi = createForm.provider === 'ZAPI';
  const editIsMeta = editAccount?.provider === 'META';
  const editIsZapi = editAccount?.provider === 'ZAPI';

  // ── Handlers: Create ──
  function openCreate() {
    setCreateForm({ ...EMPTY_CREATE });
    setCreateError('');
    setShowCreate(true);
  }

  function isCreateValid(): boolean {
    if (!createForm.displayPhone || !createForm.accessToken) return false;
    if (isMeta && !createForm.phoneNumberId) return false;
    if (isZapi && !createForm.instanceId) return false;
    return true;
  }

  async function handleCreate() {
    if (!isCreateValid()) {
      setCreateError('Preencha os campos obrigatórios.');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const payload: Record<string, unknown> = {
        provider: createForm.provider,
        displayPhone: createForm.displayPhone,
        accessToken: createForm.accessToken,
      };

      if (isMeta) {
        payload.phoneNumberId = createForm.phoneNumberId;
        if (createForm.businessName) payload.businessName = createForm.businessName;
        if (createForm.wabaId) payload.wabaId = createForm.wabaId;
      } else {
        // Z-API: phoneNumberId = número limpo do telefone, instanceId = ID da instância
        payload.phoneNumberId = createForm.displayPhone.replace(/\D/g, '');
        payload.instanceId = createForm.instanceId;
        if (createForm.businessName) payload.businessName = createForm.businessName;
        if (createForm.clientToken) payload.clientToken = createForm.clientToken;
      }

      await api.post('/whatsapp/accounts', payload);
      setShowCreate(false);
      fetchAccounts();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao criar conta.';
      setCreateError(msg);
    } finally {
      setCreating(false);
    }
  }

  // ── Handlers: Edit ──
  function openEdit(account: WhatsAppAccount) {
    setEditForm({
      displayPhone: account.displayPhone,
      businessName: account.businessName ?? '',
      accessToken: '',
      wabaId: account.wabaId ?? '',
      instanceId: account.instanceId ?? '',
      clientToken: '',
      isActive: account.isActive,
    });
    setEditError('');
    setEditAccount(account);
  }

  async function handleEdit() {
    if (!editAccount) return;
    setEditing(true);
    setEditError('');
    try {
      const payload: Record<string, unknown> = {};
      if (editForm.displayPhone !== editAccount.displayPhone) payload.displayPhone = editForm.displayPhone;
      if (editForm.businessName !== (editAccount.businessName ?? '')) payload.businessName = editForm.businessName;
      if (editForm.accessToken) payload.accessToken = editForm.accessToken;
      if (editForm.isActive !== editAccount.isActive) payload.isActive = editForm.isActive;

      // Campos específicos por provider
      if (editAccount.provider === 'META') {
        if (editForm.wabaId !== (editAccount.wabaId ?? '')) payload.wabaId = editForm.wabaId;
      } else {
        if (editForm.instanceId && editForm.instanceId !== (editAccount.instanceId ?? '')) {
          payload.instanceId = editForm.instanceId;
        }
        if (editForm.clientToken) payload.clientToken = editForm.clientToken;
      }

      if (Object.keys(payload).length === 0) {
        setEditAccount(null);
        return;
      }

      await api.patch(`/whatsapp/accounts/${editAccount.id}`, payload);
      setEditAccount(null);
      fetchAccounts();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar conta.';
      setEditError(msg);
    } finally {
      setEditing(false);
    }
  }

  // ── Handlers: Delete ──
  async function handleDelete() {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      await api.delete(`/whatsapp/accounts/${deleteConfirm.id}`);
      setDeleteConfirm(null);
      fetchAccounts();
    } catch (err) {
      console.error('Erro ao excluir conta:', err);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 bg-dark-bg overflow-y-auto">
        {/* Header */}
        <div className="bg-dark-bg border-b border-dark-border px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-dark-text">Contas WhatsApp</h1>
              <p className="text-sm text-dark-text-muted mt-0.5">
                Gerencie as contas WhatsApp Business da organização
              </p>
            </div>
            {isAdmin && (
              <button
                onClick={openCreate}
                className="px-4 py-2 text-sm bg-teal-400 text-white rounded-lg
                           hover:bg-teal-500 transition-colors font-medium"
              >
                + Nova Conta
              </button>
            )}
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-6 py-6">
          {/* Tabela */}
          <div className="bg-dark-bg-card rounded-lg shadow-sm border border-white/[0.06] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-dark-bg text-dark-text-secondary text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Provider</th>
                    <th className="px-4 py-3 text-left">Telefone</th>
                    <th className="px-4 py-3 text-left">Empresa</th>
                    <th className="px-4 py-3 text-left">ID</th>
                    <th className="px-4 py-3 text-left">Criada em</th>
                    {isAdmin && <th className="px-4 py-3 text-right">Ações</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {fetchError ? (
                    <tr>
                      <td colSpan={isAdmin ? 7 : 6} className="px-4 py-8 text-center">
                        <div className="text-red-500 text-sm mb-2">{fetchError}</div>
                        <button
                          onClick={fetchAccounts}
                          className="px-3 py-1 text-xs bg-dark-bg-elevated text-dark-text-secondary rounded hover:bg-dark-bg-elevated"
                        >
                          Tentar novamente
                        </button>
                      </td>
                    </tr>
                  ) : loading ? (
                    <tr>
                      <td colSpan={isAdmin ? 7 : 6} className="px-4 py-8 text-center text-dark-text-muted">
                        Carregando...
                      </td>
                    </tr>
                  ) : accounts.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 7 : 6} className="px-4 py-12 text-center text-dark-text-muted">
                        <div className="mb-2"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.5" className="mx-auto"><path d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg></div>
                        <p className="font-medium">Nenhuma conta cadastrada</p>
                        <p className="text-xs mt-1">
                          {isAdmin ? 'Clique em "Nova Conta" para adicionar.' : 'Peça a um administrador para configurar.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    accounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-dark-bg">
                        <td className="px-4 py-3">
                          <StatusBadge active={acc.isActive} />
                        </td>
                        <td className="px-4 py-3">
                          <ProviderBadge provider={acc.provider ?? 'META'} />
                        </td>
                        <td className="px-4 py-3 font-medium text-dark-text">{acc.displayPhone}</td>
                        <td className="px-4 py-3 text-dark-text-secondary">{acc.businessName ?? '—'}</td>
                        <td className="px-4 py-3 text-dark-text-muted font-mono text-xs">
                          {acc.provider === 'ZAPI'
                            ? acc.instanceId ?? acc.phoneNumberId
                            : acc.phoneNumberId}
                        </td>
                        <td className="px-4 py-3 text-dark-text-muted text-xs">{formatDate(acc.createdAt)}</td>
                        {isAdmin && (
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openEdit(acc)}
                                className="px-2 py-1 text-xs text-teal-400 hover:bg-teal-400/10 rounded transition-colors"
                                title="Editar"
                              >
                                Editar
                              </button>
                              {isOwner && (
                                <button
                                  onClick={() => setDeleteConfirm(acc)}
                                  className="px-2 py-1 text-xs text-red-400 hover:bg-red-400/10 rounded transition-colors"
                                  title="Excluir"
                                >
                                  Excluir
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Paginação */}
            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-dark-border bg-dark-bg">
                <p className="text-xs text-dark-text-muted">
                  {meta.total} conta{meta.total !== 1 ? 's' : ''} • Página {meta.page}/{meta.totalPages}
                </p>
                <div className="flex gap-1">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={!meta.hasPrev}
                    className="px-3 py-1 text-sm border border-dark-border rounded hover:bg-dark-bg-elevated
                               disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    ← Anterior
                  </button>
                  <button
                    onClick={() => setPage((p) => p + 1)}
                    disabled={!meta.hasNext}
                    className="px-3 py-1 text-sm border border-dark-border rounded hover:bg-dark-bg-elevated
                               disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Próxima →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Modal: Criar Conta ── */}
        {showCreate && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="bg-dark-bg-card border border-white/[0.06] rounded-xl shadow-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
              <h2 className="text-lg font-semibold text-dark-text mb-4">Nova Conta WhatsApp</h2>

              {createError && (
                <div className="mb-4 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">
                  {createError}
                </div>
              )}

              <div className="space-y-3">
                {/* Provider selector */}
                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-2">
                    Provider <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setCreateForm({ ...createForm, provider: 'META' })}
                      className={`flex-1 px-4 py-3 rounded-lg border-2 text-sm font-medium transition-all ${
                        isMeta
                          ? 'border-blue-500 bg-blue-500/10 text-blue-400'
                          : 'border-white/[0.06] bg-dark-bg-elevated text-dark-text-muted hover:border-white/[0.1]'
                      }`}
                    >
                      <div className="font-semibold">Meta Cloud API</div>
                      <div className="text-xs mt-0.5 opacity-75">API oficial (Business Manager)</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreateForm({ ...createForm, provider: 'ZAPI' })}
                      className={`flex-1 px-4 py-3 rounded-lg border-2 text-sm font-medium transition-all ${
                        isZapi
                          ? 'border-purple-500 bg-purple-500/10 text-purple-400'
                          : 'border-white/[0.06] bg-dark-bg-elevated text-dark-text-muted hover:border-white/[0.1]'
                      }`}
                    >
                      <div className="font-semibold">Z-API</div>
                      <div className="text-xs mt-0.5 opacity-75">Conexão via QR Code</div>
                    </button>
                  </div>
                </div>

                {/* ── Campos META ── */}
                {isMeta && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-dark-text-secondary mb-1">
                        Phone Number ID <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={createForm.phoneNumberId}
                        onChange={(e) => setCreateForm({ ...createForm, phoneNumberId: e.target.value })}
                        placeholder="ID obtido no Meta Business Manager"
                        className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                                   focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-dark-text-secondary mb-1">WABA ID</label>
                      <input
                        type="text"
                        value={createForm.wabaId}
                        onChange={(e) => setCreateForm({ ...createForm, wabaId: e.target.value })}
                        placeholder="WhatsApp Business Account ID (opcional)"
                        className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                                   focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                    </div>
                  </>
                )}

                {/* ── Campos Z-API ── */}
                {isZapi && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-dark-text-secondary mb-1">
                        ID da Instância <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={createForm.instanceId}
                        onChange={(e) => setCreateForm({ ...createForm, instanceId: e.target.value })}
                        placeholder="Ex: 9461E46A88F891077F193550"
                        className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm font-mono text-dark-text placeholder:text-dark-text-muted
                                   focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                      <p className="text-xs text-dark-text-muted mt-1">
                        Encontre no painel Z-API: a URL da instância segue o padrão
                        api.z-api.io/instances/<strong className="text-dark-text-secondary">ID_AQUI</strong>/token/...
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-dark-text-secondary mb-1">
                        Client-Token
                      </label>
                      <input
                        type="password"
                        value={createForm.clientToken}
                        onChange={(e) => setCreateForm({ ...createForm, clientToken: e.target.value })}
                        placeholder="Token de segurança para webhooks (opcional)"
                        className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm font-mono text-dark-text placeholder:text-dark-text-muted
                                   focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                      <p className="text-xs text-dark-text-muted mt-1">
                        Configurado na aba Segurança da instância Z-API.
                      </p>
                    </div>
                  </>
                )}

                {/* ── Campos comuns ── */}
                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-1">
                    Telefone <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={createForm.displayPhone}
                    onChange={(e) => setCreateForm({ ...createForm, displayPhone: e.target.value })}
                    placeholder="+55 11 99999-9999"
                    className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                               focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-1">
                    Nome da Empresa
                  </label>
                  <input
                    type="text"
                    value={createForm.businessName}
                    onChange={(e) => setCreateForm({ ...createForm, businessName: e.target.value })}
                    placeholder="Minha Empresa Ltda."
                    className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                               focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-1">
                    {isMeta ? 'Access Token (Meta API)' : 'Token da Instância (Z-API)'} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={createForm.accessToken}
                    onChange={(e) => setCreateForm({ ...createForm, accessToken: e.target.value })}
                    placeholder={isMeta ? 'Token da Cloud API' : 'Token na URL: .../token/TOKEN_AQUI/...'}
                    className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm font-mono text-dark-text placeholder:text-dark-text-muted
                               focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                  <p className="text-xs text-dark-text-muted mt-1">
                    Armazenado com encriptação AES-256-GCM. Nunca exibido novamente.
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-6">
                <button
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-elevated rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleCreate}
                  disabled={creating || !isCreateValid()}
                  className="px-4 py-2 text-sm bg-teal-400 text-white rounded-lg
                             hover:bg-teal-500 transition-colors font-medium
                             disabled:bg-dark-border disabled:cursor-not-allowed"
                >
                  {creating ? 'Criando...' : 'Criar Conta'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Modal: Editar Conta ── */}
        {editAccount && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="bg-dark-bg-card border border-white/[0.06] rounded-xl shadow-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center gap-2 mb-1">
                <h2 className="text-lg font-semibold text-dark-text">Editar Conta</h2>
                <ProviderBadge provider={editAccount.provider ?? 'META'} />
              </div>
              <p className="text-sm text-dark-text-muted mb-4">{editAccount.displayPhone}</p>

              {editError && (
                <div className="mb-4 px-3 py-2 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">
                  {editError}
                </div>
              )}

              <div className="space-y-3">
                {/* displayPhone */}
                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-1">Telefone</label>
                  <input
                    type="text"
                    value={editForm.displayPhone}
                    onChange={(e) => setEditForm({ ...editForm, displayPhone: e.target.value })}
                    className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                               focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>

                {/* businessName */}
                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-1">Nome da Empresa</label>
                  <input
                    type="text"
                    value={editForm.businessName}
                    onChange={(e) => setEditForm({ ...editForm, businessName: e.target.value })}
                    className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                               focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>

                {/* accessToken */}
                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-1">
                    {editIsMeta ? 'Novo Access Token' : 'Novo Token da Instância'}
                  </label>
                  <input
                    type="password"
                    value={editForm.accessToken}
                    onChange={(e) => setEditForm({ ...editForm, accessToken: e.target.value })}
                    placeholder="Deixe vazio para manter o atual"
                    className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm font-mono text-dark-text placeholder:text-dark-text-muted
                               focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                  />
                </div>

                {/* Campos META */}
                {editIsMeta && (
                  <div>
                    <label className="block text-sm font-medium text-dark-text-secondary mb-1">WABA ID</label>
                    <input
                      type="text"
                      value={editForm.wabaId}
                      onChange={(e) => setEditForm({ ...editForm, wabaId: e.target.value })}
                      className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                                 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>
                )}

                {/* Campos Z-API */}
                {editIsZapi && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-dark-text-secondary mb-1">Instance ID</label>
                      <input
                        type="text"
                        value={editForm.instanceId}
                        onChange={(e) => setEditForm({ ...editForm, instanceId: e.target.value })}
                        placeholder={editAccount.instanceId ?? ''}
                        className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                                   focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-dark-text-secondary mb-1">Client-Token</label>
                      <input
                        type="password"
                        value={editForm.clientToken}
                        onChange={(e) => setEditForm({ ...editForm, clientToken: e.target.value })}
                        placeholder="Deixe vazio para manter o atual"
                        className="w-full px-3 py-2 bg-dark-bg-elevated border border-white/[0.06] rounded-lg text-sm font-mono text-dark-text placeholder:text-dark-text-muted
                                   focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                      />
                    </div>
                  </>
                )}

                {/* isActive */}
                <div className="flex items-center gap-3 pt-2">
                  <button
                    onClick={() => setEditForm({ ...editForm, isActive: !editForm.isActive })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors
                      ${editForm.isActive ? 'bg-teal-400' : 'bg-dark-border'}`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-dark-bg transition-transform
                        ${editForm.isActive ? 'translate-x-6' : 'translate-x-1'}`}
                    />
                  </button>
                  <span className="text-sm text-dark-text-secondary">
                    {editForm.isActive ? 'Conta ativa' : 'Conta inativa'}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-6">
                <button
                  onClick={() => setEditAccount(null)}
                  className="px-4 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-elevated rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleEdit}
                  disabled={editing}
                  className="px-4 py-2 text-sm bg-teal-400 text-white rounded-lg
                             hover:bg-teal-500 transition-colors font-medium
                             disabled:bg-dark-border disabled:cursor-not-allowed"
                >
                  {editing ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Modal: Confirmar Exclusão ── */}
        {deleteConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="bg-dark-bg-card border border-white/[0.06] rounded-xl shadow-xl p-6 w-full max-w-md mx-4">
              <h2 className="text-lg font-semibold text-dark-text mb-2">Excluir Conta</h2>
              <p className="text-sm text-dark-text-secondary mb-1">
                Tem certeza que deseja excluir a conta:
              </p>
              <p className="text-sm font-medium text-dark-text mb-4">
                {deleteConfirm.displayPhone}
                {deleteConfirm.businessName ? ` — ${deleteConfirm.businessName}` : ''}
              </p>
              <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 mb-4">
                <p className="text-xs text-amber-400">
                  Esta ação é um soft delete (LGPD). Os dados serão marcados como removidos
                  mas preservados para auditoria pelo período de retenção.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setDeleteConfirm(null)}
                  className="px-4 py-2 text-sm text-dark-text-secondary hover:bg-dark-bg-elevated rounded-lg transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg
                             hover:bg-red-700 transition-colors font-medium
                             disabled:bg-dark-border disabled:cursor-not-allowed"
                >
                  {deleting ? 'Excluindo...' : 'Confirmar Exclusão'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
