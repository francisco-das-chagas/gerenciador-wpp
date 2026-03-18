/**
 * /contacts — Gestão de Contatos WhatsApp.
 *
 * Features:
 * - Listagem paginada com busca textual e filtro por tags
 * - Modal de criação (waId, name, email, tags)
 * - Modal de edição (name, email, tags)
 * - Importação em lote via CSV/XLSX (até 5000)
 * - Soft delete com confirmação
 *
 * Permissões:
 * - VIEWER: visualizar
 * - MEMBER: criar, editar
 * - ADMIN: excluir, importar
 *
 * UI: Dark Premium Theme — Dark Premium
 */
'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '../../../lib/api'
import { useAuth } from '../../../lib/auth/auth-context'
import {
  CSV_COLUMN_MAPPINGS,
  findColumnValue
} from '../../../lib/constants/csv-mappings'

// ── Types ──────────────────────────────────

interface Contact {
  id: string
  waId: string
  name: string | null
  email: string | null
  optedIn: boolean
  optedInAt: string | null
  lastCustomerMsgAt: string | null
  tags: string[]
  createdAt: string
  updatedAt: string
}

interface PaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNext: boolean
  hasPrev: boolean
}

interface ImportResult {
  total: number
  created: number
  updated: number
  errors: Array<{ index: number; waId: string; reason: string }>
}

interface ParsedContact {
  waId: string
  name?: string
  email?: string
  tags?: string[]
  metadata?: Record<string, unknown>
}

interface WhatsAppAccount {
  id: string
  displayPhone: string
  businessName: string | null
  provider: string
  isActive: boolean
}

// ── Role helpers ──────────────────────────

const ROLE_LEVEL: Record<string, number> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3
}
function hasRole(r: string, min: string): boolean {
  return (ROLE_LEVEL[r] ?? 0) >= (ROLE_LEVEL[min] ?? 0)
}

// ── Helpers ──────────────────────────────

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit'
  })
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Carrega SheetJS via <script> em runtime (evita erro Webpack com https:// import).
 * Usa crossOrigin + referrerPolicy para mitigar riscos de CDN externo.
 * NOTA: SRI (integrity hash) não suportado no SheetJS CDN oficial —
 * se possível, migrar para npm install xlsx no futuro.
 */
const XLSX_CDN =
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'

function loadXLSX(): Promise<any> {
  if (typeof window !== 'undefined' && (window as any).XLSX) {
    return Promise.resolve((window as any).XLSX)
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = XLSX_CDN
    script.crossOrigin = 'anonymous'
    script.referrerPolicy = 'no-referrer'
    script.onload = () => resolve((window as any).XLSX)
    script.onerror = () =>
      reject(new Error('Falha ao carregar biblioteca XLSX'))
    document.head.appendChild(script)
  })
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Parse CSV respeitando campos com aspas */
function parseCSV(text: string): Record<string, string>[] {
  const lines: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (
      (ch === '\n' || (ch === '\r' && text[i + 1] === '\n')) &&
      !inQuotes
    ) {
      lines.push(current)
      current = ''
      if (ch === '\r') i++
    } else {
      current += ch
    }
  }
  if (current.trim()) lines.push(current)

  if (lines.length < 2) return []

  const parseRow = (line: string): string[] => {
    const fields: string[] = []
    let field = ''
    let inQ = false
    for (let i = 0; i < line.length; i++) {
      const c = line[i]
      if (c === '"') {
        if (inQ && line[i + 1] === '"') {
          field += '"'
          i++
        } else inQ = !inQ
      } else if (c === ',' && !inQ) {
        fields.push(field)
        field = ''
      } else {
        field += c
      }
    }
    fields.push(field)
    return fields
  }

  // Remove BOM
  const headerLine = (lines[0] ?? '').replace(/^\uFEFF/, '')
  const headers = parseRow(headerLine).map(h => h.trim())

  return lines
    .slice(1)
    .map(line => {
      const values = parseRow(line)
      const row: Record<string, string> = {}
      headers.forEach((h, i) => {
        row[h] = (values[i] ?? '').trim()
      })
      return row
    })
    .filter(row => Object.values(row).some(v => v))
}

/** Mapeia uma row do CSV/XLSX para ParsedContact */
function mapRowToContact(row: Record<string, string>): ParsedContact | null {
  const rawPhone = findColumnValue(row, CSV_COLUMN_MAPPINGS.phone) ?? ''
  const waId = rawPhone.replace(/\D/g, '')
  if (!waId || waId.length < 10 || waId.length > 15) return null

  const name = findColumnValue(row, CSV_COLUMN_MAPPINGS.name) ?? ''
  const rawEmail = (
    findColumnValue(row, CSV_COLUMN_MAPPINGS.email) ?? ''
  ).trim()
  // Validar formato de email — backend rejeita emails inválidos
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  const email = rawEmail && emailRegex.test(rawEmail) ? rawEmail : ''

  const rawTags = findColumnValue(row, CSV_COLUMN_MAPPINGS.tags) ?? ''
  const tags = rawTags
    ? rawTags
        .split(/[,;]/)
        .map(t => t.trim())
        .filter(Boolean)
    : []

  const metadata: Record<string, unknown> = {}
  const metaMapping: Record<string, string> = {
    'Razão Social': 'razaoSocial',
    CPF: 'cpf',
    Categoria: 'categoria',
    'Tipo de contato': 'tipoContato',
    'Tipos de Pessoa': 'tipoPessoa',
    Facebook: 'facebook',
    Instagram: 'instagram',
    Telegram: 'telegram',
    Notas: 'notas',
    Origem: 'origem',
    'Nome CEO': 'nomeCeo',
    'ID Externo': 'idExterno',
    'Numero do processo': 'numeroProcesso',
    'Escritório de atendimento': 'escritorioAtendimento',
    Contabilidade: 'contabilidade',
    Laçador: 'lacador',
    'Nota de avaliação': 'notaAvaliacao'
  }

  for (const [csvKey, metaKey] of Object.entries(metaMapping)) {
    if (row[csvKey]?.trim()) {
      metadata[metaKey] = row[csvKey].trim()
    }
  }

  const contact: ParsedContact = { waId }
  if (name) contact.name = name
  if (email) contact.email = email
  if (tags.length > 0) contact.tags = tags
  if (Object.keys(metadata).length > 0) contact.metadata = metadata

  return contact
}

// ── Página principal ──────────────────────

export default function ContactsPage() {
  const { user } = useAuth()
  const router = useRouter()
  const isMember = user ? hasRole(user.role, 'MEMBER') : false
  const isAdmin = user ? hasRole(user.role, 'ADMIN') : false

  // State
  const [contacts, setContacts] = useState<Contact[]>([])
  const [meta, setMeta] = useState<PaginationMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [tagFilter, setTagFilter] = useState('')

  // Modals
  const [showCreate, setShowCreate] = useState(false)
  const [editContact, setEditContact] = useState<Contact | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<Contact | null>(null)
  const [showImport, setShowImport] = useState(false)

  // Create form
  const [createForm, setCreateForm] = useState({
    waId: '',
    name: '',
    email: '',
    tags: ''
  })
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  // Edit form
  const [editForm, setEditForm] = useState({ name: '', email: '', tags: '' })
  const [editing, setEditing] = useState(false)
  const [editError, setEditError] = useState('')

  // Delete
  const [deleting, setDeleting] = useState(false)

  // Import (CSV/XLSX)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [parsedContacts, setParsedContacts] = useState<ParsedContact[]>([])
  const [parseError, setParseError] = useState('')
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState<{
    current: number
    total: number
  } | null>(null)
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const [importError, setImportError] = useState('')
  const [dragActive, setDragActive] = useState(false)

  // Start Conversation
  const [showStartChat, setShowStartChat] = useState(false)
  const [chatContact, setChatContact] = useState<Contact | null>(null)
  const [waAccounts, setWaAccounts] = useState<WhatsAppAccount[]>([])
  const [loadingAccounts, setLoadingAccounts] = useState(false)
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [startingChat, setStartingChat] = useState(false)
  const [startChatError, setStartChatError] = useState('')

  // ── Fetch ──
  const fetchContacts = useCallback(async () => {
    try {
      setLoading(true)
      const params = new URLSearchParams()
      params.set('page', String(page))
      params.set('limit', '25')
      if (search) params.set('search', search)
      if (tagFilter) params.set('tags', tagFilter)

      const res = await api.get<{ items: Contact[]; meta: PaginationMeta }>(
        `/contacts?${params.toString()}`
      )
      setContacts(res.data.items ?? [])
      setMeta(res.data.meta ?? null)
    } catch (err) {
      console.error('Erro ao buscar contatos:', err)
    } finally {
      setLoading(false)
    }
  }, [page, search, tagFilter])

  useEffect(() => {
    fetchContacts()
  }, [fetchContacts])

  function handleSearch() {
    setSearch(searchInput)
    setPage(1)
  }

  // ── Create ──
  function openCreate() {
    setCreateForm({ waId: '', name: '', email: '', tags: '' })
    setCreateError('')
    setShowCreate(true)
  }

  async function handleCreate() {
    if (!createForm.waId) {
      setCreateError('Número WhatsApp é obrigatório.')
      return
    }
    if (!/^\d{10,15}$/.test(createForm.waId)) {
      setCreateError('Número deve conter 10-15 dígitos.')
      return
    }
    setCreating(true)
    setCreateError('')
    try {
      const payload: Record<string, unknown> = { waId: createForm.waId }
      if (createForm.name) payload.name = createForm.name
      if (createForm.email) payload.email = createForm.email
      if (createForm.tags)
        payload.tags = createForm.tags
          .split(',')
          .map(t => t.trim())
          .filter(Boolean)
      await api.post('/contacts', payload)
      setShowCreate(false)
      fetchContacts()
    } catch (err: unknown) {
      setCreateError(
        err instanceof Error ? err.message : 'Erro ao criar contato.'
      )
    } finally {
      setCreating(false)
    }
  }

  // ── Edit ──
  function openEdit(c: Contact) {
    setEditForm({
      name: c.name ?? '',
      email: c.email ?? '',
      tags: c.tags.join(', ')
    })
    setEditError('')
    setEditContact(c)
  }

  async function handleEdit() {
    if (!editContact) return
    setEditing(true)
    setEditError('')
    try {
      const payload: Record<string, unknown> = {}
      if (editForm.name !== (editContact.name ?? ''))
        payload.name = editForm.name
      if (editForm.email !== (editContact.email ?? ''))
        payload.email = editForm.email
      const newTags = editForm.tags
        .split(',')
        .map(t => t.trim())
        .filter(Boolean)
      if (JSON.stringify(newTags) !== JSON.stringify(editContact.tags))
        payload.tags = newTags
      if (Object.keys(payload).length === 0) {
        setEditContact(null)
        return
      }
      await api.patch(`/contacts/${editContact.id}`, payload)
      setEditContact(null)
      fetchContacts()
    } catch (err: unknown) {
      setEditError(
        err instanceof Error ? err.message : 'Erro ao atualizar contato.'
      )
    } finally {
      setEditing(false)
    }
  }

  // ── Delete ──
  async function handleDelete() {
    if (!deleteConfirm) return
    setDeleting(true)
    try {
      await api.delete(`/contacts/${deleteConfirm.id}`)
      setDeleteConfirm(null)
      fetchContacts()
    } catch (err) {
      console.error('Erro ao excluir:', err)
    } finally {
      setDeleting(false)
    }
  }

  // ── Import (CSV/XLSX) ──
  function openImport() {
    setImportFile(null)
    setParsedContacts([])
    setParseError('')
    setImportResult(null)
    setImportError('')
    setImportProgress(null)
    setShowImport(true)
  }

  async function handleFileSelect(file: File) {
    setImportFile(file)
    setParsedContacts([])
    setParseError('')
    setImportResult(null)
    setImportError('')

    const ext = file.name.split('.').pop()?.toLowerCase()

    try {
      let rows: Record<string, string>[] = []

      if (ext === 'csv' || ext === 'txt') {
        const text = await file.text()
        rows = parseCSV(text)
      } else if (ext === 'xlsx' || ext === 'xls') {
        try {
          const XLSX = await loadXLSX()
          const buffer = await file.arrayBuffer()
          const workbook = XLSX.read(buffer, { type: 'array' })
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
          rows = XLSX.utils.sheet_to_json(firstSheet, {
            raw: false,
            defval: ''
          }) as Record<string, string>[]
        } catch {
          setParseError(
            'Erro ao ler arquivo XLSX. Tente converter para CSV primeiro.'
          )
          return
        }
      } else {
        setParseError('Formato não suportado. Use .csv ou .xlsx')
        return
      }

      if (rows.length === 0) {
        setParseError('Nenhuma linha encontrada no arquivo.')
        return
      }

      const mapped: ParsedContact[] = []
      let skipped = 0

      for (const row of rows) {
        const contact = mapRowToContact(row)
        if (contact) {
          mapped.push(contact)
        } else {
          skipped++
        }
      }

      if (mapped.length === 0) {
        setParseError(
          `Nenhum contato válido encontrado. ${skipped} linhas sem número de celular válido (10-15 dígitos).`
        )
        return
      }

      const uniqueMap = new Map<string, ParsedContact>()
      for (const c of mapped) {
        uniqueMap.set(c.waId, c)
      }
      const unique = Array.from(uniqueMap.values())

      setParsedContacts(unique)
      if (skipped > 0) {
        setParseError(`${skipped} linha(s) ignorada(s) (sem celular válido).`)
      }
    } catch (err) {
      setParseError(
        'Erro ao processar arquivo: ' +
          (err instanceof Error ? err.message : String(err))
      )
    }
  }

  // ── Iniciar Conversa ──
  async function openStartChat(contact: Contact) {
    setChatContact(contact)
    setSelectedAccountId('')
    setStartChatError('')
    setShowStartChat(true)
    setLoadingAccounts(true)
    try {
      const res = await api.get<{ items: WhatsAppAccount[] }>(
        '/whatsapp/accounts?limit=50'
      )
      const active = (res.data.items ?? []).filter(a => a.isActive)
      setWaAccounts(active)
      if (active.length === 1) setSelectedAccountId(active[0]?.id ?? '')
    } catch {
      setStartChatError('Erro ao carregar contas WhatsApp.')
    } finally {
      setLoadingAccounts(false)
    }
  }

  async function handleStartChat() {
    if (!chatContact || !selectedAccountId) return
    setStartingChat(true)
    setStartChatError('')
    try {
      const res = await api.post<{
        conversation: { id: string }
        created: boolean
      }>('/conversations', {
        contactId: chatContact.id,
        whatsappAccountId: selectedAccountId
      })
      setShowStartChat(false)
      router.push(`/chat?conversationId=${res.data.conversation.id}`)
    } catch (err: unknown) {
      setStartChatError(
        err instanceof Error ? err.message : 'Erro ao iniciar conversa.'
      )
    } finally {
      setStartingChat(false)
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragActive(false)
    const file = e.dataTransfer.files[0]
    if (file) handleFileSelect(file)
  }

  async function handleImport() {
    if (parsedContacts.length === 0) return
    setImporting(true)
    setImportError('')
    setImportResult(null)

    const batchSize = 500
    const totalBatches = Math.ceil(parsedContacts.length / batchSize)
    let totalCreated = 0
    let totalUpdated = 0
    const allErrors: ImportResult['errors'] = []

    try {
      for (let i = 0; i < totalBatches; i++) {
        const batch = parsedContacts.slice(i * batchSize, (i + 1) * batchSize)
        setImportProgress({
          current: i * batchSize,
          total: parsedContacts.length
        })

        const res = await api.post<ImportResult>('/contacts/import', {
          contacts: batch
        })
        totalCreated += res.data.created
        totalUpdated += res.data.updated
        if (res.data.errors?.length) {
          allErrors.push(
            ...res.data.errors.map(e => ({
              ...e,
              index: e.index + i * batchSize
            }))
          )
        }
      }

      setImportProgress({
        current: parsedContacts.length,
        total: parsedContacts.length
      })
      setImportResult({
        total: parsedContacts.length,
        created: totalCreated,
        updated: totalUpdated,
        errors: allErrors
      })
      fetchContacts()
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Erro na importação.')
    } finally {
      setImporting(false)
      setTimeout(() => setImportProgress(null), 1000)
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 bg-dark-bg-elevated overflow-y-auto">
        {/* Header — Satin Bar (Dark Premium) */}
        <div
          className="px-6 py-4 sticky top-0 z-10"
          style={{
            background:
              'linear-gradient(180deg, rgba(15, 23, 41, 0.95) 0%, rgba(11, 17, 32, 0.98) 100%)',
            backdropFilter: 'blur(12px)',
            boxShadow:
              '0 1px 8px rgba(0,0,0,0.4), inset 0 -1px 0 rgba(255,255,255,0.04)'
          }}
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold text-dark-text">Contatos</h1>
              <p className="text-sm text-dark-text-secondary mt-0.5">
                {meta
                  ? `${meta.total} contato${meta.total !== 1 ? 's' : ''} cadastrado${meta.total !== 1 ? 's' : ''}`
                  : 'Carregando...'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <button
                  onClick={openImport}
                  className="btn-dark-ghost flex items-center gap-1.5 px-4 py-2 text-sm"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={2}
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"
                    />
                  </svg>
                  Importar CSV
                </button>
              )}
              {isMember && (
                <button
                  onClick={openCreate}
                  className="btn-dark-primary px-4 py-2 text-sm font-medium"
                >
                  + Novo Contato
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-6 py-6 space-y-4">
          {/* Busca e filtros */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-1.5 flex-1 min-w-[250px]">
              <input
                type="text"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSearch()}
                placeholder="Buscar por nome, número ou e-mail..."
                className="input-dark flex-1"
              />
              <button
                onClick={handleSearch}
                className="btn-dark-primary px-4 py-2 text-sm"
              >
                Buscar
              </button>
            </div>
            <input
              type="text"
              value={tagFilter}
              onChange={e => {
                setTagFilter(e.target.value)
                setPage(1)
              }}
              placeholder="Filtrar por tag..."
              className="input-dark w-48"
            />
          </div>

          {/* Tabela — Bento Card */}
          <div className="dark-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr
                    className="text-xs uppercase text-dark-text-secondary"
                    style={{
                      background: 'rgba(255,255,255,0.03)',
                      boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.06)'
                    }}
                  >
                    <th className="px-4 py-3 text-left font-semibold">
                      Contato
                    </th>
                    <th className="px-4 py-3 text-left font-semibold">
                      Número
                    </th>
                    <th className="px-4 py-3 text-left font-semibold">Tags</th>
                    <th className="px-4 py-3 text-left font-semibold">
                      Criado
                    </th>
                    {isMember && (
                      <th className="px-4 py-3 text-right font-semibold">
                        Ações
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-dark-text/5">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={isMember ? 5 : 4}
                        className="px-4 py-8 text-center text-dark-text-secondary"
                      >
                        <div className="flex items-center justify-center gap-2">
                          <div className="w-5 h-5 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
                          Carregando...
                        </div>
                      </td>
                    </tr>
                  ) : contacts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={isMember ? 5 : 4}
                        className="px-4 py-12 text-center"
                      >
                        <div className="mb-3 flex justify-center">
                          <div
                            className="w-14 h-14 rounded-full flex items-center justify-center"
                            style={{
                              background:
                                'linear-gradient(145deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)',
                              boxShadow:
                                'inset 0 2px 4px rgba(255,255,255,0.06)'
                            }}
                          >
                            <svg
                              className="w-7 h-7 text-dark-text-secondary/60"
                              fill="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                            </svg>
                          </div>
                        </div>
                        <p className="font-medium text-dark-text">
                          Nenhum contato encontrado
                        </p>
                        <p className="text-xs mt-1 text-dark-text-secondary">
                          {search
                            ? 'Tente alterar os filtros de busca.'
                            : 'Adicione contatos para começar.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    contacts.map(c => (
                      <tr
                        key={c.id}
                        className="hover:bg-teal-400/[0.02] transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div>
                            <p className="font-medium text-dark-text">
                              {c.name ?? '—'}
                            </p>
                            {c.email && (
                              <p className="text-xs text-dark-text-secondary">
                                {c.email}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-dark-text-secondary">
                          {c.waId}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {c.tags.length > 0 ? (
                              c.tags.map(t => (
                                <span
                                  key={t}
                                  className="badge-navy text-[11px] px-2 py-0.5"
                                >
                                  {t}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-dark-text-secondary/40">
                                —
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-dark-text-secondary">
                          {formatDate(c.createdAt)}
                        </td>
                        {isMember && (
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openStartChat(c)}
                                className="px-2.5 py-1 text-xs text-dark-text font-medium rounded-bento-sm
                                           hover:bg-teal-400/[0.06] transition-colors"
                                title="Iniciar conversa"
                              >
                                Conversar
                              </button>
                              <button
                                onClick={() => openEdit(c)}
                                className="px-2.5 py-1 text-xs text-dark-text-secondary hover:text-dark-text
                                           rounded-bento-sm hover:bg-teal-400/[0.06] transition-colors"
                              >
                                Editar
                              </button>
                              {isAdmin && (
                                <button
                                  onClick={() => setDeleteConfirm(c)}
                                  className="px-2.5 py-1 text-xs text-teal-400/70 hover:text-teal-400
                                             rounded-bento-sm hover:bg-teal-400/[0.06] transition-colors"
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

            {/* Paginação — Satin Footer */}
            {meta && meta.totalPages > 1 && (
              <div
                className="flex items-center justify-between px-4 py-3"
                style={{
                  background: 'rgba(255,255,255,0.02)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)'
                }}
              >
                <p className="text-xs text-dark-text-secondary">
                  {meta.total} contato{meta.total !== 1 ? 's' : ''} — Página{' '}
                  {meta.page}/{meta.totalPages}
                </p>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={!meta.hasPrev}
                    className="btn-dark-ghost px-3 py-1 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Anterior
                  </button>
                  <button
                    onClick={() => setPage(p => p + 1)}
                    disabled={!meta.hasNext}
                    className="btn-dark-ghost px-3 py-1 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Próxima
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Modal: Criar Contato ── */}
        {showCreate && (
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="dark-card p-6 w-full max-w-lg mx-4">
              <h2 className="text-lg font-semibold text-dark-text mb-4">
                Novo Contato
              </h2>
              {createError && (
                <div
                  className="mb-4 px-4 py-3 rounded-bento-sm flex items-center gap-2"
                  style={{
                    background: 'rgba(20,184,166,0.08)',
                    border: '1px solid rgba(20,184,166,0.15)'
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#14B8A6"
                    strokeWidth="2"
                    className="flex-shrink-0"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <p className="text-sm text-teal-400">{createError}</p>
                </div>
              )}
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-dark-text mb-1.5">
                    Número WhatsApp <span className="text-teal-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={createForm.waId}
                    onChange={e =>
                      setCreateForm({
                        ...createForm,
                        waId: e.target.value.replace(/\D/g, '')
                      })
                    }
                    placeholder="5511999999999 (apenas dígitos)"
                    className="input-dark w-full font-mono"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-dark-text mb-1.5">
                    Nome
                  </label>
                  <input
                    type="text"
                    value={createForm.name}
                    onChange={e =>
                      setCreateForm({ ...createForm, name: e.target.value })
                    }
                    placeholder="Nome do contato"
                    className="input-dark w-full"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-dark-text mb-1.5">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={createForm.email}
                    onChange={e =>
                      setCreateForm({ ...createForm, email: e.target.value })
                    }
                    placeholder="email@exemplo.com"
                    className="input-dark w-full"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-dark-text mb-1.5">
                    Tags
                  </label>
                  <input
                    type="text"
                    value={createForm.tags}
                    onChange={e =>
                      setCreateForm({ ...createForm, tags: e.target.value })
                    }
                    placeholder="cliente, vip, lead (separadas por vírgula)"
                    className="input-dark w-full"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <button
                  onClick={() => setShowCreate(false)}
                  className="btn-dark-ghost px-4 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleCreate}
                  disabled={creating || !createForm.waId}
                  className="btn-dark-primary px-4 py-2 text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {creating ? 'Criando...' : 'Criar Contato'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Modal: Editar Contato ── */}
        {editContact && (
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="dark-card p-6 w-full max-w-lg mx-4">
              <h2 className="text-lg font-semibold text-dark-text mb-1">
                Editar Contato
              </h2>
              <p className="text-sm text-dark-text-secondary mb-4 font-mono">
                {editContact.waId}
              </p>
              {editError && (
                <div
                  className="mb-4 px-4 py-3 rounded-bento-sm flex items-center gap-2"
                  style={{
                    background: 'rgba(20,184,166,0.08)',
                    border: '1px solid rgba(20,184,166,0.15)'
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#14B8A6"
                    strokeWidth="2"
                    className="flex-shrink-0"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <p className="text-sm text-teal-400">{editError}</p>
                </div>
              )}
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-dark-text mb-1.5">
                    Nome
                  </label>
                  <input
                    type="text"
                    value={editForm.name}
                    onChange={e =>
                      setEditForm({ ...editForm, name: e.target.value })
                    }
                    className="input-dark w-full"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-dark-text mb-1.5">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={editForm.email}
                    onChange={e =>
                      setEditForm({ ...editForm, email: e.target.value })
                    }
                    className="input-dark w-full"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-dark-text mb-1.5">
                    Tags
                  </label>
                  <input
                    type="text"
                    value={editForm.tags}
                    onChange={e =>
                      setEditForm({ ...editForm, tags: e.target.value })
                    }
                    placeholder="Separadas por vírgula"
                    className="input-dark w-full"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <button
                  onClick={() => setEditContact(null)}
                  className="btn-dark-ghost px-4 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleEdit}
                  disabled={editing}
                  className="btn-dark-primary px-4 py-2 text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {editing ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Modal: Confirmar Exclusão ── */}
        {deleteConfirm && (
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="dark-card p-6 w-full max-w-md mx-4">
              <h2 className="text-lg font-semibold text-dark-text mb-2">
                Excluir Contato
              </h2>
              <p className="text-sm text-dark-text-secondary mb-1">
                Tem certeza que deseja excluir:
              </p>
              <p className="text-sm font-medium text-dark-text mb-4">
                {deleteConfirm.name ?? deleteConfirm.waId}
                {deleteConfirm.name ? ` (${deleteConfirm.waId})` : ''}
              </p>
              <div
                className="rounded-bento-sm px-4 py-3 mb-4"
                style={{
                  background: 'rgba(20,184,166,0.06)',
                  border: '1px solid rgba(20,184,166,0.12)'
                }}
              >
                <p className="text-xs text-teal-400/80">
                  Soft delete (LGPD). Dados preservados para auditoria.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setDeleteConfirm(null)}
                  className="btn-dark-ghost px-4 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="px-4 py-2 text-sm font-medium rounded-bento-sm text-white transition-all
                             disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: deleting
                      ? '#aaa'
                      : 'linear-gradient(145deg, #0D9488 0%, #14B8A6 50%, #0F766E 100%)',
                    boxShadow: deleting
                      ? 'none'
                      : '0 4px 12px rgba(20,184,166,0.25), inset 0 1px 0 rgba(255,255,255,0.15)'
                  }}
                >
                  {deleting ? 'Excluindo...' : 'Confirmar Exclusão'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Modal: Importar Contatos (CSV/XLSX) ── */}
        {showImport && (
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="dark-card p-6 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-dark-text">
                    Importar Contatos
                  </h2>
                  <p className="text-sm text-dark-text-secondary">
                    Arraste um arquivo CSV ou XLSX, ou clique para selecionar.
                  </p>
                </div>
                <button
                  onClick={() => setShowImport(false)}
                  className="w-8 h-8 rounded-bento-sm flex items-center justify-center hover:bg-teal-400/[0.06] transition-colors"
                >
                  <svg
                    className="w-5 h-5 text-dark-text-secondary"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={2}
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6 18 18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>

              {/* Drop zone — Dark Theme dashed */}
              <div
                onDragOver={e => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-bento p-8 text-center cursor-pointer transition-all"
                style={{
                  border: `2px dashed ${dragActive ? '#E2E8F0' : 'rgba(255,255,255,0.15)'}`,
                  background: dragActive
                    ? 'rgba(255,255,255,0.04)'
                    : 'linear-gradient(145deg, rgba(255,255,255,0.02) 0%, rgba(247,248,250,0.01) 100%)',
                  boxShadow: dragActive
                    ? 'inset 0 2px 8px rgba(255,255,255,0.06)'
                    : 'inset 0 1px 3px rgba(255,255,255,0.01)'
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0]
                    if (f) handleFileSelect(f)
                  }}
                />
                <div
                  className="w-14 h-14 mx-auto mb-3 rounded-full flex items-center justify-center"
                  style={{
                    background:
                      'linear-gradient(145deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)',
                    boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.06)'
                  }}
                >
                  <svg
                    className="w-7 h-7 text-dark-text-secondary"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.5}
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m6.75 12-3-3m0 0-3 3m3-3v6m-1.5-15H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z"
                    />
                  </svg>
                </div>
                {importFile ? (
                  <p className="text-sm text-dark-text font-medium">
                    {importFile.name}
                  </p>
                ) : (
                  <>
                    <p className="text-sm text-dark-text font-medium">
                      Arraste o arquivo aqui
                    </p>
                    <p className="text-xs text-dark-text-secondary mt-1">
                      ou clique para selecionar — CSV, XLSX
                    </p>
                  </>
                )}
              </div>

              {/* Parse errors */}
              {parseError && (
                <div
                  className="mt-3 px-4 py-3 rounded-bento-sm text-sm"
                  style={{
                    background:
                      parsedContacts.length > 0
                        ? 'rgba(20,184,166,0.06)'
                        : 'rgba(20,184,166,0.08)',
                    border: `1px solid rgba(20,184,166,${parsedContacts.length > 0 ? '0.10' : '0.15'})`,
                    color: '#14B8A6'
                  }}
                >
                  {parseError}
                </div>
              )}

              {/* Preview */}
              {parsedContacts.length > 0 && (
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-medium text-dark-text">
                      {parsedContacts.length} contato(s) prontos para importar
                    </p>
                    <button
                      onClick={() => {
                        setParsedContacts([])
                        setImportFile(null)
                        setParseError('')
                        if (fileInputRef.current)
                          fileInputRef.current.value = ''
                      }}
                      className="text-xs text-dark-text-secondary hover:text-teal-400 transition-colors"
                    >
                      Limpar
                    </button>
                  </div>

                  {/* Mini table preview */}
                  <div
                    className="rounded-bento-sm overflow-hidden max-h-48 overflow-y-auto"
                    style={{
                      border: '1px solid rgba(255,255,255,0.08)',
                      boxShadow: 'inset 0 1px 3px rgba(255,255,255,0.04)'
                    }}
                  >
                    <table className="w-full text-xs">
                      <thead
                        className="text-dark-text-secondary uppercase sticky top-0"
                        style={{ background: 'rgba(255,255,255,0.03)' }}
                      >
                        <tr>
                          <th className="px-3 py-2 text-left">Número</th>
                          <th className="px-3 py-2 text-left">Nome</th>
                          <th className="px-3 py-2 text-left">E-mail</th>
                          <th className="px-3 py-2 text-left">Tags</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-dark-text/5">
                        {parsedContacts.slice(0, 10).map((c, i) => (
                          <tr key={i} className="hover:bg-teal-400/[0.02]">
                            <td className="px-3 py-1.5 font-mono text-dark-text">
                              {c.waId}
                            </td>
                            <td className="px-3 py-1.5 text-dark-text">
                              {c.name ?? '—'}
                            </td>
                            <td className="px-3 py-1.5 text-dark-text-secondary">
                              {c.email ?? '—'}
                            </td>
                            <td className="px-3 py-1.5 text-dark-text-secondary">
                              {c.tags?.join(', ') ?? '—'}
                            </td>
                          </tr>
                        ))}
                        {parsedContacts.length > 10 && (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-1.5 text-center text-dark-text-secondary/60"
                            >
                              ... e mais {parsedContacts.length - 10} contato(s)
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Progress bar — Dark Theme */}
                  {importProgress && (
                    <div className="mt-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs text-dark-text-secondary">
                          Importando...
                        </span>
                        <span className="text-xs font-medium text-dark-text">
                          {Math.round(
                            (importProgress.current / importProgress.total) *
                              100
                          )}
                          %
                        </span>
                      </div>
                      <div
                        className="w-full h-2 rounded-full overflow-hidden"
                        style={{
                          background: 'rgba(255,255,255,0.06)',
                          boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.08)'
                        }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${(importProgress.current / importProgress.total) * 100}%`,
                            background:
                              'linear-gradient(90deg, #E2E8F0 0%, #1E293B 100%)',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                          }}
                        />
                      </div>
                      <p className="text-xs text-dark-text-secondary mt-1">
                        {importProgress.current} de {importProgress.total}
                      </p>
                    </div>
                  )}

                  {/* Import result */}
                  {importResult && (
                    <div
                      className="mt-3 px-4 py-3 rounded-bento-sm text-sm"
                      style={{
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.10)'
                      }}
                    >
                      <p className="font-medium text-dark-text">
                        Importação concluída
                      </p>
                      <p className="text-dark-text">
                        Total: {importResult.total} — Criados:{' '}
                        {importResult.created} — Atualizados:{' '}
                        {importResult.updated}
                      </p>
                      {importResult.errors.length > 0 && (
                        <div className="mt-2">
                          <p className="text-teal-400 font-medium text-xs">
                            {importResult.errors.length} erro(s):
                          </p>
                          <ul className="list-disc list-inside text-xs text-teal-400/70 mt-1">
                            {importResult.errors.slice(0, 5).map((e, i) => (
                              <li key={i}>
                                #{e.index} ({e.waId}): {e.reason}
                              </li>
                            ))}
                            {importResult.errors.length > 5 && (
                              <li>
                                ...e mais {importResult.errors.length - 5}
                              </li>
                            )}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {importError && (
                    <div
                      className="mt-3 px-4 py-3 rounded-bento-sm text-sm text-teal-400"
                      style={{
                        background: 'rgba(20,184,166,0.08)',
                        border: '1px solid rgba(20,184,166,0.15)'
                      }}
                    >
                      {importError}
                    </div>
                  )}

                  {/* Import button */}
                  {!importResult && (
                    <button
                      onClick={handleImport}
                      disabled={importing}
                      className="mt-4 w-full btn-dark-primary py-2.5 text-sm font-medium flex items-center justify-center gap-2
                        disabled:opacity-50 disabled:cursor-wait"
                    >
                      {importing ? (
                        <>
                          <svg
                            className="w-4 h-4 animate-spin"
                            fill="none"
                            viewBox="0 0 24 24"
                          >
                            <circle
                              className="opacity-25"
                              cx="12"
                              cy="12"
                              r="10"
                              stroke="currentColor"
                              strokeWidth="4"
                            />
                            <path
                              className="opacity-75"
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                            />
                          </svg>
                          Importando...
                        </>
                      ) : (
                        <>
                          <svg
                            className="w-4 h-4"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth={2}
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5"
                            />
                          </svg>
                          Importar {parsedContacts.length} contato(s)
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}

              {/* Info sobre formato — Satin info box */}
              <div
                className="mt-4 rounded-bento-sm px-4 py-3"
                style={{
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.06)'
                }}
              >
                <p className="text-xs text-dark-text font-medium mb-1">
                  Colunas reconhecidas:
                </p>
                <p className="text-xs text-dark-text-secondary">
                  Celular (obrigatório), Nome, E-mail, Tags, Razão Social, CPF,
                  Categoria, Tipo de contato, Facebook, Instagram, Telegram,
                  Notas, Origem, ID Externo
                </p>
                <p className="text-xs text-dark-text-secondary mt-1">
                  Campos extras são salvos em metadados. Duplicatas (mesmo
                  número) são atualizadas.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── Modal: Iniciar Conversa ── */}
        {showStartChat && chatContact && (
          <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50">
            <div className="dark-card p-6 w-full max-w-md mx-4">
              <h2 className="text-lg font-semibold text-dark-text mb-1">
                Iniciar Conversa
              </h2>
              <p className="text-sm text-dark-text-secondary mb-4">
                {chatContact.name ?? chatContact.waId}
                {chatContact.name ? (
                  <span className="font-mono ml-1 text-dark-text-secondary/60">
                    ({chatContact.waId})
                  </span>
                ) : null}
              </p>

              {startChatError && (
                <div
                  className="mb-4 px-4 py-3 rounded-bento-sm flex items-center gap-2"
                  style={{
                    background: 'rgba(20,184,166,0.08)',
                    border: '1px solid rgba(20,184,166,0.15)'
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#14B8A6"
                    strokeWidth="2"
                    className="flex-shrink-0"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <p className="text-sm text-teal-400">{startChatError}</p>
                </div>
              )}

              {loadingAccounts ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-6 h-6 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
                  <span className="ml-2 text-sm text-dark-text-secondary">
                    Carregando contas...
                  </span>
                </div>
              ) : waAccounts.length === 0 ? (
                <div className="py-6 text-center">
                  <p className="text-sm text-dark-text-secondary">
                    Nenhuma conta WhatsApp ativa encontrada.
                  </p>
                  <p className="text-xs mt-1 text-dark-text-secondary/70">
                    Configure uma conta em Configurações → WhatsApp.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-dark-text mb-2">
                    Selecione a conta WhatsApp:
                  </label>
                  {waAccounts.map(acc => (
                    <button
                      key={acc.id}
                      onClick={() => setSelectedAccountId(acc.id)}
                      className="w-full flex items-center gap-3 px-4 py-3 rounded-bento-sm text-left transition-all"
                      style={{
                        background:
                          selectedAccountId === acc.id
                            ? 'rgba(255,255,255,0.05)'
                            : 'linear-gradient(145deg, rgba(255,255,255,0.05) 0%, rgba(247,248,250,0.6) 100%)',
                        border:
                          selectedAccountId === acc.id
                            ? '2px solid #E2E8F0'
                            : '2px solid rgba(255,255,255,0.08)',
                        boxShadow:
                          selectedAccountId === acc.id
                            ? '0 2px 8px rgba(255,255,255,0.10), inset 0 1px 0 rgba(255,255,255,0.6)'
                            : '0 1px 3px rgba(255,255,255,0.04)'
                      }}
                    >
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
                        style={{
                          background:
                            selectedAccountId === acc.id
                              ? 'linear-gradient(145deg, #1E293B 0%, #E2E8F0 100%)'
                              : 'linear-gradient(145deg, rgba(255,255,255,0.06) 0%, rgba(255,255,255,0.02) 100%)',
                          boxShadow:
                            selectedAccountId === acc.id
                              ? '0 2px 6px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.1)'
                              : 'inset 0 1px 3px rgba(255,255,255,0.06)',
                          color:
                            selectedAccountId === acc.id ? '#fff' : '#5A6A80'
                        }}
                      >
                        <svg
                          className="w-5 h-5"
                          fill="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                          <path d="M12 2C6.477 2 2 6.477 2 12c0 1.89.525 3.66 1.438 5.168L2 22l4.832-1.438A9.955 9.955 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18a8 8 0 01-4.283-1.233l-.307-.184-2.87.853.853-2.87-.184-.307A8 8 0 1112 20z" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-dark-text truncate">
                          {acc.businessName ?? 'Conta WhatsApp'}
                        </p>
                        <p className="text-xs text-dark-text-secondary font-mono">
                          {acc.displayPhone}
                        </p>
                      </div>
                      <span
                        className={`badge-navy text-[10px] px-2 py-0.5 ${
                          acc.provider !== 'META' ? 'badge-teal' : ''
                        }`}
                      >
                        {acc.provider === 'META' ? 'Cloud API' : 'Z-API'}
                      </span>
                      {selectedAccountId === acc.id && (
                        <svg
                          className="w-5 h-5 text-dark-text flex-shrink-0"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                            clipRule="evenodd"
                          />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 mt-6">
                <button
                  onClick={() => setShowStartChat(false)}
                  className="btn-dark-ghost px-4 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleStartChat}
                  disabled={startingChat || !selectedAccountId}
                  className="btn-dark-primary px-4 py-2 text-sm font-medium flex items-center gap-2
                    disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {startingChat ? (
                    <>
                      <svg
                        className="w-4 h-4 animate-spin"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                        />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                        />
                      </svg>
                      Abrindo...
                    </>
                  ) : (
                    'Iniciar Conversa'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
