/**
 * Painel Administrativo — Gestão de Contas WhatsApp, Membros e Equipes.
 *
 * Abas:
 * 1. Contas WhatsApp — CRUD de contas Z-API/Meta
 * 2. Membros — CRUD de usuários da organização
 * 3. Grupos — Equipes de atendentes (Cível, Previdenciário, Trabalhista etc.)
 *
 * UI: Dark Premium Theme — Dark Premium
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth/auth-context';
import { extractErrorMessage } from '../../../lib/extract-error';
import { PhoneIcon, UsersIcon, GridIcon, ChevronLeftIcon, InfoCircleIcon, CloseIcon } from '../../../components/icons';
import { SATIN_HEADER, TABLE_HEADER, TAB_BAR_BG, NEO_ICON_CIRCLE, KNOB_AVATAR, KNOB_AVATAR_BORDERED, ERROR_BANNER, SATIN_DIVIDER, COLOR_PICKER } from '../../../lib/neo-skeu-styles';

// ═══════════════ TYPES ═══════════════

interface WhatsAppAccount {
  id: string;
  provider: string;
  phoneNumberId: string;
  displayPhone: string;
  businessName: string | null;
  instanceId: string | null;
  isActive: boolean;
  createdAt: string;
}

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

interface TeamMember {
  id: string;
  createdAt: string;
  user: { id: string; name: string; email: string; role: string; isActive: boolean };
}

interface Team {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  isActive: boolean;
  createdAt: string;
  members: TeamMember[];
}

type Tab = 'accounts' | 'members' | 'teams';

// ═══════════════ MAIN PAGE ═══════════════

const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

export default function AdminPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>('accounts');

  useEffect(() => {
    if (user && (ROLE_LEVEL[user.role] ?? 0) < ROLE_LEVEL['ADMIN']) {
      router.replace('/dashboard');
    }
  }, [user, router]);

  if (!user || (ROLE_LEVEL[user.role] ?? 0) < ROLE_LEVEL['ADMIN']) {
    return null;
  }

  const tabs: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: 'accounts', label: 'Contas WhatsApp', icon: <PhoneIcon /> },
    { key: 'members', label: 'Membros', icon: <UsersIcon /> },
    { key: 'teams', label: 'Grupos', icon: <GridIcon /> },
  ];

  return (
    <>
      <div className="flex flex-col h-full bg-dark-bg-elevated">
        {/* Header — Satin gradient */}
        <div
          className="px-6 py-4"
          style={SATIN_HEADER}
        >
          <h1 className="text-xl font-bold text-dark-text">Administração</h1>
          <p className="text-sm text-dark-text-secondary mt-0.5">Gerencie contas, membros e equipes da organização</p>
        </div>

        {/* Tab bar — Dark Theme satin */}
        <div
          className="px-6"
          style={TAB_BAR_BG}
        >
          <div className="flex gap-0">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2
                  ${activeTab === tab.key
                    ? 'border-teal-400 text-teal-400'
                    : 'border-transparent text-dark-text-secondary hover:text-dark-text'
                  }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'accounts' && <AccountsTab />}
          {activeTab === 'members' && <MembersTab />}
          {activeTab === 'teams' && <TeamsTab />}
        </div>
      </div>
    </>
  );
}

// ═══════════════ CONTAS WHATSAPP ═══════════════

function AccountsTab() {
  const [accounts, setAccounts] = useState<WhatsAppAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    provider: 'ZAPI',
    phoneNumberId: '',
    displayPhone: '',
    businessName: '',
    accessToken: '',
    instanceId: '',
    clientToken: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await api.get<{ items: WhatsAppAccount[] }>('/whatsapp/accounts');
      setAccounts(res.data.items ?? []);
    } catch {
      setError('Erro ao carregar contas');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAccounts(); }, [fetchAccounts]);

  function openCreate() {
    setForm({ provider: 'ZAPI', phoneNumberId: '', displayPhone: '', businessName: '', accessToken: '', instanceId: '', clientToken: '' });
    setEditingId(null);
    setShowForm(true);
    setError('');
  }

  function openEdit(acc: WhatsAppAccount) {
    setForm({
      provider: acc.provider,
      phoneNumberId: acc.phoneNumberId,
      displayPhone: acc.displayPhone,
      businessName: acc.businessName ?? '',
      accessToken: '',
      instanceId: acc.instanceId ?? '',
      clientToken: '',
    });
    setEditingId(acc.id);
    setShowForm(true);
    setError('');
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        const payload: Record<string, unknown> = {};
        if (form.displayPhone) payload.displayPhone = form.displayPhone;
        if (form.businessName) payload.businessName = form.businessName;
        if (form.accessToken) payload.accessToken = form.accessToken;
        await api.patch(`/whatsapp/accounts/${editingId}`, payload);
      } else {
        await api.post('/whatsapp/accounts', {
          provider: form.provider,
          phoneNumberId: form.phoneNumberId,
          displayPhone: form.displayPhone,
          businessName: form.businessName || undefined,
          accessToken: form.accessToken,
          ...(form.provider === 'ZAPI' && {
            instanceId: form.instanceId,
            clientToken: form.clientToken || undefined,
          }),
        });
      }
      setShowForm(false);
      fetchAccounts();
    } catch (err: unknown) {
      setError(extractErrorMessage(err, 'Erro ao salvar conta'));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(acc: WhatsAppAccount) {
    try {
      await api.patch(`/whatsapp/accounts/${acc.id}`, { isActive: !acc.isActive });
      fetchAccounts();
    } catch {
      setError('Erro ao alterar status');
    }
  }

  if (loading) return <LoadingSpinner />;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-dark-text">Contas WhatsApp ({accounts.length})</h2>
        <button onClick={openCreate} className="btn-dark-primary px-4 py-2 text-sm font-medium">
          + Nova Conta
        </button>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* Form — Bento card inline */}
      {showForm && (
        <div className="dark-card p-5">
          <h3 className="font-semibold text-dark-text mb-4">{editingId ? 'Editar Conta' : 'Nova Conta WhatsApp'}</h3>
          <div className="grid grid-cols-2 gap-4">
            {!editingId && (
              <div>
                <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Provedor</label>
                <select value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} className="input-dark w-full text-sm">
                  <option value="ZAPI">Z-API</option>
                  <option value="META">Meta (oficial)</option>
                </select>
              </div>
            )}
            {!editingId && (
              <div>
                <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Phone Number ID</label>
                <input value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} className="input-dark w-full text-sm" />
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Telefone (exibição)</label>
              <input value={form.displayPhone} onChange={(e) => setForm({ ...form, displayPhone: e.target.value })} placeholder="+55 11 99999-9999" className="input-dark w-full text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Nome do Negócio</label>
              <input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="input-dark w-full text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Access Token {editingId && '(deixe vazio para manter)'}</label>
              <input type="password" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} className="input-dark w-full text-sm" />
            </div>
            {form.provider === 'ZAPI' && !editingId && (
              <>
                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Instance ID (Z-API)</label>
                  <input value={form.instanceId} onChange={(e) => setForm({ ...form, instanceId: e.target.value })} className="input-dark w-full text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Client Token (Z-API, opcional)</label>
                  <input value={form.clientToken} onChange={(e) => setForm({ ...form, clientToken: e.target.value })} className="input-dark w-full text-sm" />
                </div>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={() => setShowForm(false)} className="btn-dark-ghost px-4 py-2 text-sm">Cancelar</button>
            <button onClick={handleSave} disabled={saving} className="btn-dark-primary px-4 py-2 text-sm font-medium disabled:opacity-40">
              {saving ? 'Salvando...' : (editingId ? 'Salvar' : 'Criar Conta')}
            </button>
          </div>
        </div>
      )}

      {/* Table — Bento card */}
      <div className="dark-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr
              style={TABLE_HEADER}
            >
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Telefone</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Negócio</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Provedor</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Status</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dark-text/5">
            {accounts.map((acc) => (
              <tr key={acc.id} className="hover:bg-teal-400/[0.02] transition-colors">
                <td className="px-4 py-3 font-medium text-dark-text">{acc.displayPhone}</td>
                <td className="px-4 py-3 text-dark-text-secondary">{acc.businessName ?? '—'}</td>
                <td className="px-4 py-3">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-xs font-medium"
                    style={{
                      background: acc.provider === 'ZAPI' ? 'rgba(255,255,255,0.08)' : 'rgba(20,184,166,0.10)',
                      color: acc.provider === 'ZAPI' ? '#E2E8F0' : '#14B8A6',
                    }}
                  >
                    {acc.provider}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => toggleActive(acc)}
                    className="px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer transition-colors"
                    style={{
                      background: acc.isActive ? 'rgba(34,120,74,0.10)' : 'rgba(20,184,166,0.12)',
                      color: acc.isActive ? '#22784A' : '#14B8A6',
                    }}
                  >
                    {acc.isActive ? 'Ativa' : 'Inativa'}
                  </button>
                </td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => openEdit(acc)} className="text-teal-400 hover:text-teal-400/80 text-sm font-medium transition-colors">Editar</button>
                </td>
              </tr>
            ))}
            {accounts.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <div
                      className="w-12 h-12 rounded-full flex items-center justify-center"
                      style={NEO_ICON_CIRCLE}
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3" />
                      </svg>
                    </div>
                    <span className="text-sm text-dark-text-secondary">Nenhuma conta cadastrada</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ═══════════════ MEMBROS ═══════════════

function MembersTab() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'MEMBER' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchUsers = useCallback(async () => {
    try {
      const res = await api.get<{ users: User[] }>('/users');
      setUsers(res.data.users ?? []);
    } catch {
      setError('Erro ao carregar membros');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  function openCreate() {
    setForm({ name: '', email: '', password: '', role: 'MEMBER' });
    setEditingUser(null);
    setShowForm(true);
    setError('');
  }

  function openEdit(u: User) {
    setForm({ name: u.name, email: u.email, password: '', role: u.role });
    setEditingUser(u);
    setShowForm(true);
    setError('');
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      if (editingUser) {
        const payload: Record<string, unknown> = {};
        if (form.name !== editingUser.name) payload.name = form.name;
        if (form.role !== editingUser.role) payload.role = form.role;
        await api.patch(`/users/${editingUser.id}`, payload);
      } else {
        await api.post('/users', {
          name: form.name,
          email: form.email,
          password: form.password,
          role: form.role,
        });
      }
      setShowForm(false);
      fetchUsers();
    } catch (err: unknown) {
      setError(extractErrorMessage(err, 'Erro ao salvar membro'));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u: User) {
    try {
      await api.patch(`/users/${u.id}`, { isActive: !u.isActive });
      fetchUsers();
    } catch {
      setError('Erro ao alterar status');
    }
  }

  const ROLE_STYLES: Record<string, { label: string; bg: string; text: string }> = {
    OWNER:  { label: 'Dono',          bg: 'rgba(20,184,166,0.12)',  text: '#14B8A6' },
    ADMIN:  { label: 'Admin',         bg: 'rgba(255,255,255,0.08)',   text: '#E2E8F0' },
    MEMBER: { label: 'Membro',        bg: 'rgba(255,255,255,0.05)',   text: '#5A6A80' },
    VIEWER: { label: 'Visualizador',  bg: 'rgba(180,130,50,0.10)', text: '#8B6914' },
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-dark-text">Membros ({users.length})</h2>
        <button onClick={openCreate} className="btn-dark-primary px-4 py-2 text-sm font-medium">
          + Novo Membro
        </button>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* Form — Bento card */}
      {showForm && (
        <div className="dark-card p-5">
          <h3 className="font-semibold text-dark-text mb-4">{editingUser ? 'Editar Membro' : 'Novo Membro'}</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Nome</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-dark w-full text-sm" />
            </div>
            {!editingUser && (
              <div>
                <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input-dark w-full text-sm" />
              </div>
            )}
            {!editingUser && (
              <div>
                <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Senha (min. 8 chars, 1 maiúscula, 1 dígito)</label>
                <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="input-dark w-full text-sm" />
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Perfil</label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="input-dark w-full text-sm" disabled={editingUser?.role === 'OWNER'}>
                <option value="ADMIN">Admin</option>
                <option value="MEMBER">Membro</option>
                <option value="VIEWER">Visualizador</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={() => setShowForm(false)} className="btn-dark-ghost px-4 py-2 text-sm">Cancelar</button>
            <button onClick={handleSave} disabled={saving} className="btn-dark-primary px-4 py-2 text-sm font-medium disabled:opacity-40">
              {saving ? 'Salvando...' : (editingUser ? 'Salvar' : 'Criar Membro')}
            </button>
          </div>
        </div>
      )}

      {/* Table — Bento card */}
      <div className="dark-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr
              style={TABLE_HEADER}
            >
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Nome</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Email</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Perfil</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Status</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Último Login</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-dark-text-secondary uppercase tracking-wide">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dark-text/5">
            {users.map((u) => {
              const rl = ROLE_STYLES[u.role] ?? { label: u.role, bg: 'rgba(255,255,255,0.05)', text: '#5A6A80' };
              return (
                <tr key={u.id} className="hover:bg-teal-400/[0.02] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {/* Knob avatar */}
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold"
                        style={KNOB_AVATAR}
                      >
                        {u.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                      </div>
                      <span className="font-medium text-dark-text">{u.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-dark-text-secondary">{u.email}</td>
                  <td className="px-4 py-3">
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-medium"
                      style={{ background: rl.bg, color: rl.text }}
                    >
                      {rl.label}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {u.role !== 'OWNER' ? (
                      <button
                        onClick={() => toggleActive(u)}
                        className="px-2.5 py-0.5 rounded-full text-xs font-medium cursor-pointer transition-colors"
                        style={{
                          background: u.isActive ? 'rgba(34,120,74,0.10)' : 'rgba(20,184,166,0.12)',
                          color: u.isActive ? '#22784A' : '#14B8A6',
                        }}
                      >
                        {u.isActive ? 'Ativo' : 'Inativo'}
                      </button>
                    ) : (
                      <span
                        className="px-2.5 py-0.5 rounded-full text-xs font-medium"
                        style={{ background: 'rgba(34,120,74,0.10)', color: '#22784A' }}
                      >
                        Ativo
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-dark-text-secondary text-xs">
                    {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('pt-BR') : 'Nunca'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {u.role !== 'OWNER' && (
                      <button onClick={() => openEdit(u)} className="text-teal-400 hover:text-teal-400/80 text-sm font-medium transition-colors">Editar</button>
                    )}
                  </td>
                </tr>
              );
            })}
            {users.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <div
                      className="w-12 h-12 rounded-full flex items-center justify-center"
                      style={NEO_ICON_CIRCLE}
                    >
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2">
                        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                        <circle cx="9" cy="7" r="4" />
                      </svg>
                    </div>
                    <span className="text-sm text-dark-text-secondary">Nenhum membro encontrado</span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ═══════════════ GRUPOS DE ATENDENTES ═══════════════

function TeamsTab() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [form, setForm] = useState({ name: '', description: '', color: '#14B8A6' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [managingTeam, setManagingTeam] = useState<Team | null>(null);
  const [memberSearch, setMemberSearch] = useState('');

  const fetchTeams = useCallback(async () => {
    try {
      const res = await api.get<{ teams: Team[] }>('/teams');
      setTeams(res.data.teams ?? []);
    } catch {
      setError('Erro ao carregar equipes');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await api.get<{ users: User[] }>('/users');
      setAllUsers(res.data.users ?? []);
    } catch { /* silent */ }
  }, []);

  useEffect(() => { fetchTeams(); fetchUsers(); }, [fetchTeams, fetchUsers]);

  function openCreate() {
    setForm({ name: '', description: '', color: '#14B8A6' });
    setEditingTeam(null);
    setShowForm(true);
    setError('');
  }

  function openEdit(t: Team) {
    setForm({ name: t.name, description: t.description ?? '', color: t.color ?? '#14B8A6' });
    setEditingTeam(t);
    setShowForm(true);
    setError('');
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      if (editingTeam) {
        const payload: Record<string, unknown> = {};
        if (form.name !== editingTeam.name) payload.name = form.name;
        if (form.description !== (editingTeam.description ?? '')) payload.description = form.description;
        if (form.color !== (editingTeam.color ?? '#14B8A6')) payload.color = form.color;
        await api.patch(`/teams/${editingTeam.id}`, payload);
      } else {
        await api.post('/teams', {
          name: form.name,
          description: form.description || undefined,
          color: form.color,
        });
      }
      setShowForm(false);
      fetchTeams();
    } catch (err: unknown) {
      setError(extractErrorMessage(err, 'Erro ao salvar equipe'));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(t: Team) {
    try {
      await api.patch(`/teams/${t.id}`, { isActive: !t.isActive });
      fetchTeams();
    } catch {
      setError('Erro ao alterar status');
    }
  }

  async function deleteTeam(t: Team) {
    if (!confirm(`Remover equipe "${t.name}"? Os membros serão desvinculados.`)) return;
    try {
      await api.delete(`/teams/${t.id}`);
      fetchTeams();
    } catch {
      setError('Erro ao remover equipe');
    }
  }

  async function addMember(teamId: string, userId: string) {
    try {
      await api.post(`/teams/${teamId}/members`, { userIds: [userId] });
      fetchTeams();
      const res = await api.get<Team>(`/teams/${teamId}`);
      setManagingTeam(res.data);
    } catch {
      setError('Erro ao adicionar membro');
    }
  }

  async function removeMember(teamId: string, userId: string) {
    try {
      await api.post(`/teams/${teamId}/members/remove`, { userIds: [userId] });
      fetchTeams();
      const res = await api.get<Team>(`/teams/${teamId}`);
      setManagingTeam(res.data);
    } catch {
      setError('Erro ao remover membro');
    }
  }

  const availableUsers = allUsers.filter((u) =>
    u.isActive &&
    !managingTeam?.members.some((m) => m.user.id === u.id) &&
    (memberSearch === '' || u.name.toLowerCase().includes(memberSearch.toLowerCase()) || u.email.toLowerCase().includes(memberSearch.toLowerCase()))
  );

  if (loading) return <LoadingSpinner />;

  // Modal de gestão de membros
  if (managingTeam) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setManagingTeam(null)}
            className="p-1.5 text-dark-text-secondary hover:text-dark-text hover:bg-teal-400/[0.06] rounded-bento-sm transition-colors"
            aria-label="Voltar para lista de equipes"
          >
            <ChevronLeftIcon size={20} />
          </button>
          <div>
            <h2 className="text-lg font-semibold text-dark-text flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-full" style={{ backgroundColor: managingTeam.color ?? '#14B8A6' }} />
              {managingTeam.name}
            </h2>
            <p className="text-sm text-dark-text-secondary">{managingTeam.members.length} membro(s)</p>
          </div>
        </div>

        {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

        {/* Membros atuais — Bento card */}
        <div className="dark-card p-4">
          <h3 className="font-medium text-dark-text mb-3">Membros da equipe</h3>
          {managingTeam.members.length === 0 ? (
            <p className="text-sm text-dark-text-secondary py-4 text-center">Nenhum membro nesta equipe</p>
          ) : (
            <div className="space-y-1">
              {managingTeam.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2.5 px-3 rounded-bento-sm hover:bg-teal-400/[0.02] transition-colors">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold"
                      style={{
                        background: 'linear-gradient(145deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 100%)',
                        boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.08), 0 1px 0 rgba(255,255,255,0.05)',
                        color: '#E2E8F0',
                      }}
                    >
                      {m.user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-dark-text">{m.user.name}</p>
                      <p className="text-xs text-dark-text-secondary">{m.user.email}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => removeMember(managingTeam.id, m.user.id)}
                    className="text-teal-400 hover:text-teal-400/80 text-xs font-medium transition-colors"
                  >
                    Remover
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Adicionar membros — Bento card */}
        <div className="dark-card p-4">
          <h3 className="font-medium text-dark-text mb-3">Adicionar membros</h3>
          <input
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="Buscar por nome ou email..."
            className="input-dark w-full text-sm mb-3"
          />
          <div className="space-y-1 max-h-60 overflow-y-auto">
            {availableUsers.map((u) => (
              <div key={u.id} className="flex items-center justify-between py-2.5 px-3 rounded-bento-sm hover:bg-teal-400/[0.02] transition-colors">
                <div className="flex items-center gap-3">
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold"
                    style={{
                      background: 'linear-gradient(145deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 100%)',
                      boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.08), 0 1px 0 rgba(255,255,255,0.05)',
                      color: '#E2E8F0',
                    }}
                  >
                    {u.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-dark-text">{u.name}</p>
                    <p className="text-xs text-dark-text-secondary">{u.email}</p>
                  </div>
                </div>
                <button
                  onClick={() => addMember(managingTeam.id, u.id)}
                  className="text-teal-400 hover:text-teal-400/80 text-xs font-medium transition-colors"
                >
                  Adicionar
                </button>
              </div>
            ))}
            {availableUsers.length === 0 && (
              <p className="text-sm text-dark-text-secondary text-center py-4">Nenhum usuário disponível</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-dark-text">Grupos de Atendentes ({teams.length})</h2>
        <button onClick={openCreate} className="btn-dark-primary px-4 py-2 text-sm font-medium">
          + Novo Grupo
        </button>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* Form — Bento card */}
      {showForm && (
        <div className="dark-card p-5">
          <h3 className="font-semibold text-dark-text mb-4">{editingTeam ? 'Editar Grupo' : 'Novo Grupo de Atendentes'}</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Nome</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex: Cível, Previdenciário..." className="input-dark w-full text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Cor</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.color}
                  onChange={(e) => setForm({ ...form, color: e.target.value })}
                  className="w-10 h-10 rounded-bento-sm cursor-pointer"
                  style={COLOR_PICKER}
                />
                <span className="text-sm text-dark-text-secondary font-mono">{form.color}</span>
              </div>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-dark-text-secondary mb-1.5">Descrição (opcional)</label>
              <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Breve descrição da equipe..." className="input-dark w-full text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={() => setShowForm(false)} className="btn-dark-ghost px-4 py-2 text-sm">Cancelar</button>
            <button onClick={handleSave} disabled={saving} className="btn-dark-primary px-4 py-2 text-sm font-medium disabled:opacity-40">
              {saving ? 'Salvando...' : (editingTeam ? 'Salvar' : 'Criar Grupo')}
            </button>
          </div>
        </div>
      )}

      {/* Cards de equipe — Bento grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {teams.map((t) => (
          <div key={t.id} className="dark-card overflow-hidden">
            {/* Header com cor — Dark Theme strip */}
            <div
              className="h-1.5"
              style={{
                background: `linear-gradient(90deg, ${t.color ?? '#14B8A6'} 0%, ${t.color ?? '#14B8A6'}88 100%)`,
              }}
            />
            <div className="p-4">
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h3 className="font-semibold text-dark-text">{t.name}</h3>
                  {t.description && <p className="text-xs text-dark-text-secondary mt-0.5">{t.description}</p>}
                </div>
                <span
                  className="px-2.5 py-0.5 rounded-full text-xs font-medium"
                  style={{
                    background: t.isActive ? 'rgba(34,120,74,0.10)' : 'rgba(20,184,166,0.12)',
                    color: t.isActive ? '#22784A' : '#14B8A6',
                  }}
                >
                  {t.isActive ? 'Ativo' : 'Inativo'}
                </span>
              </div>

              {/* Membros preview — Knob avatars */}
              <div className="flex items-center gap-1 mt-3 mb-3">
                {t.members.slice(0, 5).map((m) => (
                  <div
                    key={m.id}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-semibold -ml-1 first:ml-0"
                    style={KNOB_AVATAR_BORDERED}
                    title={m.user.name}
                  >
                    {m.user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
                  </div>
                ))}
                {t.members.length > 5 && (
                  <span className="text-xs text-dark-text-secondary ml-1">+{t.members.length - 5}</span>
                )}
                {t.members.length === 0 && (
                  <span className="text-xs text-dark-text-secondary">Sem membros</span>
                )}
              </div>

              {/* Ações — satin divider */}
              <div
                className="flex items-center gap-2 pt-3"
                style={SATIN_DIVIDER}
              >
                <button
                  onClick={() => setManagingTeam(t)}
                  className="flex-1 text-xs text-teal-400 hover:bg-teal-400/[0.06] rounded-bento-sm px-2 py-1.5 font-medium transition-colors"
                >
                  Membros ({t.members.length})
                </button>
                <button onClick={() => openEdit(t)} className="text-xs text-dark-text-secondary hover:text-dark-text hover:bg-teal-400/[0.06] rounded-bento-sm px-2 py-1.5 font-medium transition-colors">
                  Editar
                </button>
                <button onClick={() => toggleActive(t)} className="text-xs text-dark-text-secondary hover:text-dark-text hover:bg-teal-400/[0.06] rounded-bento-sm px-2 py-1.5 font-medium transition-colors">
                  {t.isActive ? 'Desativar' : 'Ativar'}
                </button>
                <button onClick={() => deleteTeam(t)} className="text-xs text-teal-400 hover:bg-teal-400/[0.06] rounded-bento-sm px-2 py-1.5 font-medium transition-colors">
                  Excluir
                </button>
              </div>
            </div>
          </div>
        ))}
        {teams.length === 0 && (
          <div className="col-span-full dark-card p-8 text-center">
            <div className="flex flex-col items-center gap-3">
              <div
                className="w-12 h-12 rounded-full flex items-center justify-center"
                style={{
                  background: 'linear-gradient(145deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)',
                  boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.06), 0 1px 0 rgba(255,255,255,0.05)',
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 9h18M9 21V9" />
                </svg>
              </div>
              <div>
                <p className="text-sm text-dark-text-secondary">Nenhum grupo de atendentes criado</p>
                <p className="text-xs text-dark-text-secondary mt-1">Crie grupos como Cível, Previdenciário, Trabalhista para organizar seus atendentes.</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════ SHARED COMPONENTS ═══════════════

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-12">
      <div className="w-8 h-8 border-[3px] border-teal-400 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function ErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      className="flex items-center justify-between rounded-bento-sm px-4 py-2.5 mb-4"
      style={ERROR_BANNER}
    >
      <div className="flex items-center gap-2">
        <InfoCircleIcon stroke="#14B8A6" className="flex-shrink-0" />
        <p className="text-sm text-teal-400">{message}</p>
      </div>
      <button onClick={onDismiss} className="text-teal-400/60 hover:text-teal-400 ml-2 transition-colors" aria-label="Fechar alerta">
        <CloseIcon />
      </button>
    </div>
  );
}
