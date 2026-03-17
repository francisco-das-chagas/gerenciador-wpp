/**
 * Banco de Análises — Página principal.
 *
 * Layout: Sidebar tree (contatos/grupos → ano → mês → dia) + área de conteúdo.
 * Dark Premium Theme: dark-card, satin glass, dark-text/wine/gray.
 */
'use client';

import { useEffect, useState, useCallback } from 'react';
import api from '../../../lib/api';

/* ── Tipos ────────────────────────────────────────────────── */
interface DayNode { day: number; count: number }
interface MonthNode { month: number; count: number; days: DayNode[] }
interface YearNode { year: number; count: number; months: MonthNode[] }
interface ContactNode {
  conversationId: string;
  name: string;
  isGroup: boolean;
  totalAnalyses: number;
  lastAnalysisAt: string;
  years: YearNode[];
}
interface TreeData { contacts: ContactNode[]; groups: ContactNode[] }

interface AnalysisItem {
  id: string;
  title: string;
  sentiment: string | null;
  messageCount: number;
  createdAt: string;
  periodStart: string | null;
  periodEnd: string | null;
  contentHtml: string;
  contentPlain: string;
  conversation?: { id: string; contact: { name: string; waId: string }; isGroup: boolean };
  createdBy?: { id: string; name: string };
}

/* ── Helpers ───────────────────────────────────────────────── */
const MONTH_NAMES = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function sentimentDot(s: string | null) {
  if (s === 'positivo') return 'bg-green-500';
  if (s === 'negativo') return 'bg-red-500';
  return 'bg-yellow-500';
}

function sentimentLabel(s: string | null) {
  if (s === 'positivo') return 'Positivo';
  if (s === 'negativo') return 'Negativo';
  return 'Neutro';
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/* ── Componente principal ─────────────────────────────────── */
export default function AnalysesPage() {
  /* State: tree */
  const [tree, setTree] = useState<TreeData | null>(null);
  const [treeLoading, setTreeLoading] = useState(true);
  const [expandedContacts, setExpandedContacts] = useState<Set<string>>(new Set());
  const [expandedYears, setExpandedYears] = useState<Set<string>>(new Set());
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  /* State: seleção */
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [selectedContactName, setSelectedContactName] = useState('');
  const [selectedDay, setSelectedDay] = useState<{ year: number; month: number; day: number } | null>(null);

  /* State: conteúdo */
  const [analyses, setAnalyses] = useState<AnalysisItem[]>([]);
  const [analysesLoading, setAnalysesLoading] = useState(false);
  const [expandedAnalysis, setExpandedAnalysis] = useState<string | null>(null);

  /* State: busca */
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AnalysisItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [isSearchMode, setIsSearchMode] = useState(false);
  const [searchTotal, setSearchTotal] = useState(0);

  /* State: sidebar tab */
  const [sidebarTab, setSidebarTab] = useState<'contacts' | 'groups'>('contacts');

  /* ── Load tree ──────────────────────────────────────────── */
  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<TreeData>('/ai/analyses/tree');
        setTree(res.data);
      } catch (err) {
        console.error('Failed to load analyses tree:', err);
      } finally {
        setTreeLoading(false);
      }
    })();
  }, []);

  /* ── Load analyses for selected contact + optional day ── */
  const loadAnalyses = useCallback(async (conversationId: string, day?: { year: number; month: number; day: number }) => {
    setAnalysesLoading(true);
    setIsSearchMode(false);
    setExpandedAnalysis(null);
    try {
      let url = `/ai/analyses?conversationId=${conversationId}&limit=50`;
      if (day) {
        const dateFrom = new Date(day.year, day.month - 1, day.day, 0, 0, 0).toISOString();
        const dateTo = new Date(day.year, day.month - 1, day.day, 23, 59, 59).toISOString();
        url += `&dateFrom=${dateFrom}&dateTo=${dateTo}`;
      }
      const res = await api.get<{ items: AnalysisItem[] }>(url);
      const payload = res.data;
      const items = Array.isArray(payload) ? payload : (payload as Record<string, unknown>)?.items ?? [];
      setAnalyses(items as AnalysisItem[]);
    } catch (err) {
      console.error('Failed to load analyses:', err);
    } finally {
      setAnalysesLoading(false);
    }
  }, []);

  /* ── Search ─────────────────────────────────────────────── */
  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) { setIsSearchMode(false); return; }
    setSearchLoading(true);
    setIsSearchMode(true);
    setExpandedAnalysis(null);
    try {
      const res = await api.get<{ items: AnalysisItem[]; pagination: { total: number } }>(
        `/ai/analyses/search?q=${encodeURIComponent(searchQuery)}&limit=50`
      );
      const payload = res.data;
      const items = (payload as Record<string, unknown>)?.items ?? [];
      const total = ((payload as Record<string, unknown>)?.pagination as Record<string, unknown>)?.total ?? 0;
      setSearchResults(items as AnalysisItem[]);
      setSearchTotal(total as number);
    } catch (err) {
      console.error('Failed to search analyses:', err);
    } finally {
      setSearchLoading(false);
    }
  }, [searchQuery]);

  /* ── Toggle helpers ─────────────────────────────────────── */
  function toggleSet(set: Set<string>, key: string, setter: (s: Set<string>) => void) {
    const next = new Set(set);
    if (next.has(key)) next.delete(key); else next.add(key);
    setter(next);
  }

  function selectContact(c: ContactNode) {
    setSelectedConversationId(c.conversationId);
    setSelectedContactName(c.name);
    setSelectedDay(null);
    loadAnalyses(c.conversationId);
    // Auto-expand
    toggleSet(expandedContacts, c.conversationId, setExpandedContacts);
  }

  function selectDay(conversationId: string, contactName: string, year: number, month: number, day: number) {
    setSelectedConversationId(conversationId);
    setSelectedContactName(contactName);
    setSelectedDay({ year, month, day });
    loadAnalyses(conversationId, { year, month, day });
  }

  /* ── Render helpers ─────────────────────────────────────── */
  const currentList = sidebarTab === 'contacts' ? tree?.contacts ?? [] : tree?.groups ?? [];

  const displayedAnalyses = isSearchMode ? searchResults : analyses;
  const displayTitle = isSearchMode
    ? `Busca: "${searchQuery}" — ${searchTotal} resultado(s)`
    : selectedDay
      ? `${selectedContactName} — ${selectedDay.day}/${String(selectedDay.month).padStart(2, '0')}/${selectedDay.year}`
      : selectedContactName || 'Selecione um contato ou grupo';

  return (
    <>
      <div className="flex flex-col h-full">
        {/* ── Header ── */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-dark-border">
          <div>
            <h1 className="text-lg font-bold text-dark-text">Banco de Análises</h1>
            <p className="text-xs text-dark-text-secondary">Histórico completo de análises por contato, grupo e período</p>
          </div>
          {/* Search */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Pesquisar análises..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              className="w-64 px-3 py-1.5 text-sm rounded-lg bg-dark-bg-elevated text-dark-text placeholder:text-dark-text-muted border border-dark-border focus:border-teal-400 focus:ring-1 focus:ring-teal-400/20 outline-none"
            />
            <button
              onClick={handleSearch}
              disabled={searchLoading}
              className="px-3 py-1.5 text-sm font-medium text-white bg-teal-400 rounded-lg hover:bg-teal-400/90 transition-colors disabled:opacity-50"
            >
              {searchLoading ? '...' : 'Buscar'}
            </button>
            {isSearchMode && (
              <button
                onClick={() => { setIsSearchMode(false); setSearchQuery(''); }}
                className="px-2 py-1.5 text-sm text-dark-text-secondary hover:text-dark-text transition-colors"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* ── Body: Sidebar + Content ── */}
        <div className="flex flex-1 min-h-0">
          {/* ── Sidebar Tree ── */}
          <div className="w-72 lg:w-80 flex-shrink-0 border-r border-dark-border flex flex-col bg-dark-bg">
            {/* Tabs: Contatos | Grupos */}
            <div className="flex border-b border-dark-border">
              <button
                onClick={() => setSidebarTab('contacts')}
                className={`flex-1 py-2.5 text-sm font-medium transition-colors ${sidebarTab === 'contacts' ? 'text-dark-text border-b-2 border-teal-400' : 'text-dark-text-secondary hover:text-dark-text'}`}
              >
                Contatos ({tree?.contacts?.length ?? 0})
              </button>
              <button
                onClick={() => setSidebarTab('groups')}
                className={`flex-1 py-2.5 text-sm font-medium transition-colors ${sidebarTab === 'groups' ? 'text-dark-text border-b-2 border-teal-400' : 'text-dark-text-secondary hover:text-dark-text'}`}
              >
                Grupos ({tree?.groups?.length ?? 0})
              </button>
            </div>

            {/* Tree */}
            <div className="flex-1 overflow-y-auto px-2 py-2">
              {treeLoading ? (
                <div className="flex items-center justify-center py-12">
                  <div className="w-6 h-6 border-2 border-teal-400 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : currentList.length === 0 ? (
                <p className="text-sm text-dark-text-secondary text-center py-8">Nenhuma análise encontrada</p>
              ) : (
                currentList.map((contact) => (
                  <div key={contact.conversationId} className="mb-0.5">
                    {/* Contact/Group node */}
                    <button
                      onClick={() => selectContact(contact)}
                      className={`w-full flex items-center gap-2 px-2 py-2 rounded-lg text-left transition-colors ${
                        selectedConversationId === contact.conversationId && !selectedDay ? 'bg-teal-400/10 text-teal-400' : 'hover:bg-dark-bg text-dark-text'
                      }`}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                        className={`flex-shrink-0 transition-transform ${expandedContacts.has(contact.conversationId) ? 'rotate-90' : ''}`}>
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                      <span className="text-sm font-medium truncate flex-1">{contact.name}</span>
                      <span className="text-xs text-dark-text-secondary bg-dark-bg-elevated px-1.5 py-0.5 rounded-full">{contact.totalAnalyses}</span>
                    </button>

                    {/* Year nodes */}
                    {expandedContacts.has(contact.conversationId) && contact.years.map((yr) => {
                      const yrKey = `${contact.conversationId}:${yr.year}`;
                      return (
                        <div key={yrKey} className="ml-5">
                          <button
                            onClick={() => toggleSet(expandedYears, yrKey, setExpandedYears)}
                            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left hover:bg-dark-bg transition-colors"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                              className={`flex-shrink-0 transition-transform ${expandedYears.has(yrKey) ? 'rotate-90' : ''}`}>
                              <polyline points="9 18 15 12 9 6" />
                            </svg>
                            <span className="text-sm text-dark-text">{yr.year}</span>
                            <span className="text-xs text-dark-text-secondary">{yr.count}</span>
                          </button>

                          {/* Month nodes */}
                          {expandedYears.has(yrKey) && yr.months.map((mo) => {
                            const moKey = `${yrKey}:${mo.month}`;
                            return (
                              <div key={moKey} className="ml-4">
                                <button
                                  onClick={() => toggleSet(expandedMonths, moKey, setExpandedMonths)}
                                  className="w-full flex items-center gap-2 px-2 py-1 rounded-md text-left hover:bg-dark-bg transition-colors"
                                >
                                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                                    className={`flex-shrink-0 transition-transform ${expandedMonths.has(moKey) ? 'rotate-90' : ''}`}>
                                    <polyline points="9 18 15 12 9 6" />
                                  </svg>
                                  <span className="text-xs font-medium text-dark-text">{MONTH_NAMES[mo.month]}</span>
                                  <span className="text-xs text-dark-text-secondary">{mo.count}</span>
                                </button>

                                {/* Day nodes */}
                                {expandedMonths.has(moKey) && mo.days.map((d) => (
                                  <button
                                    key={d.day}
                                    onClick={() => selectDay(contact.conversationId, contact.name, yr.year, mo.month, d.day)}
                                    className={`w-full ml-4 flex items-center gap-2 px-2 py-1 rounded-md text-left transition-colors ${
                                      selectedDay?.year === yr.year && selectedDay?.month === mo.month && selectedDay?.day === d.day && selectedConversationId === contact.conversationId
                                        ? 'bg-teal-400/10 text-teal-400' : 'hover:bg-dark-bg text-dark-text-secondary'
                                    }`}
                                  >
                                    <span className="text-xs">{String(d.day).padStart(2, '0')}/{String(mo.month).padStart(2, '0')}</span>
                                    <span className="text-xs opacity-60">({d.count})</span>
                                  </button>
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* ── Content Area ── */}
          <div className="flex-1 flex flex-col min-h-0 bg-dark-bg-elevated">
            {/* Content header */}
            <div className="px-5 py-3 border-b border-dark-border bg-dark-bg">
              <h2 className="text-sm font-semibold text-dark-text">{displayTitle}</h2>
              {!isSearchMode && selectedConversationId && (
                <p className="text-xs text-dark-text-secondary mt-0.5">{analyses.length} análise(s)</p>
              )}
            </div>

            {/* Content body */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {analysesLoading || searchLoading ? (
                <div className="flex items-center justify-center py-16">
                  <div className="w-8 h-8 border-[3px] border-teal-400 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : !selectedConversationId && !isSearchMode ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#CBD5E0" strokeWidth="1.5" className="mb-3">
                    <path d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <p className="text-sm font-medium text-dark-text">Selecione um contato ou grupo</p>
                  <p className="text-xs text-dark-text-secondary mt-1">Navegue pela árvore à esquerda ou use a busca</p>
                </div>
              ) : displayedAnalyses.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <p className="text-sm text-dark-text-secondary">Nenhuma análise encontrada</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {displayedAnalyses.map((a) => (
                    <div key={a.id} className="bg-dark-bg rounded-xl border border-dark-border overflow-hidden shadow-sm">
                      {/* Analysis header */}
                      <button
                        onClick={() => setExpandedAnalysis(expandedAnalysis === a.id ? null : a.id)}
                        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-dark-bg/50 transition-colors"
                      >
                        <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${sentimentDot(a.sentiment)}`} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-dark-text truncate">{a.title}</p>
                          <p className="text-xs text-dark-text-secondary">
                            {formatDate(a.createdAt)} — {a.messageCount} msgs — {sentimentLabel(a.sentiment)}
                            {isSearchMode && a.conversation && (
                              <span className="ml-2 text-teal-400">• {a.conversation.contact?.name ?? a.conversation.contact?.waId}</span>
                            )}
                          </p>
                        </div>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#A0AEC0" strokeWidth="2"
                          className={`flex-shrink-0 transition-transform ${expandedAnalysis === a.id ? 'rotate-180' : ''}`}>
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>

                      {/* Analysis content (expanded) */}
                      {expandedAnalysis === a.id && (
                        <div className="border-t border-dark-border px-5 py-4">
                          <div
                            className="prose prose-sm max-w-none text-dark-text/85 [&_h1]:text-base [&_h1]:font-bold [&_h1]:text-dark-text [&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-dark-text [&_h3]:text-sm [&_h3]:font-medium"
                            dangerouslySetInnerHTML={{ __html: a.contentHtml || a.contentPlain }}
                          />
                          {a.createdBy && (
                            <p className="text-xs text-dark-text-secondary mt-4 pt-3 border-t border-dark-border">
                              Criado por {a.createdBy.name} • {a.periodStart && a.periodEnd
                                ? `Período: ${new Date(a.periodStart).toLocaleDateString('pt-BR')} a ${new Date(a.periodEnd).toLocaleDateString('pt-BR')}`
                                : ''}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
