/**
 * Configurações da Análise Diária com IA.
 *
 * Permite ao admin:
 * - Configurar horário da análise automática (HH:mm BRT)
 * - Disparar análise manual sob demanda
 * - Visualizar logs de execução (runs) com itens expandíveis
 * - Reanalisar itens que falharam
 */
'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../../../lib/auth/auth-context';
import { useSocketEvent } from '../../../../lib/hooks/use-socket';
import { api } from '../../../../lib/api';

/* ── Tipos ────────────────────────────────────── */
interface RunSummary {
  id: string;
  status: string;
  trigger: string;
  total: number;
  success: number;
  failed: number;
  startedAt: string;
  completedAt: string | null;
}

interface RunItem {
  id: string;
  contactName: string;
  status: string;
  errorMessage: string | null;
  processedAt: string | null;
  conversationId: string;
}

interface RunDetail extends RunSummary {
  items: RunItem[];
}

interface ProgressEvent {
  runId: string;
  current: number;
  total: number;
  percent: number;
  contactName: string;
  phase: 'processing' | 'completed';
  success?: number;
  failed?: number;
}

/* ── Helpers ──────────────────────────────────── */
function formatDate(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusBadge(status: string) {
  const map: Record<string, { bg: string; text: string; label: string }> = {
    completed: { bg: 'bg-emerald-500/10', text: 'text-emerald-400', label: 'Sucesso' },
    completed_with_errors: { bg: 'bg-amber-500/10', text: 'text-amber-400', label: 'Parcial' },
    error: { bg: 'bg-red-500/10', text: 'text-red-400', label: 'Erro' },
    running: { bg: 'bg-blue-500/10', text: 'text-blue-400', label: 'Executando' },
    success: { bg: 'bg-emerald-500/10', text: 'text-emerald-400', label: 'OK' },
    pending: { bg: 'bg-dark-bg', text: 'text-dark-text-muted', label: 'Pendente' },
  };
  const s = map[status] ?? { bg: 'bg-dark-bg', text: 'text-dark-text-muted', label: status };
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  );
}

/* ── Componente principal ─────────────────────── */
export default function DailyAnalysisSettingsPage() {
  const { user } = useAuth();
  const isAdmin = user && ['OWNER', 'ADMIN'].includes(user.role);

  // ── Config state ──
  const [time, setTime] = useState('14:30');
  const [savedTime, setSavedTime] = useState('14:30');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // ── Runs state ──
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [runsTotal, setRunsTotal] = useState(0);
  const [runsPage, setRunsPage] = useState(1);
  const [runsTotalPages, setRunsTotalPages] = useState(1);
  const [runsLoading, setRunsLoading] = useState(false);

  // ── Detail state ──
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [runDetail, setRunDetail] = useState<RunDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);

  // ── Progresso em tempo real ──
  const [progress, setProgress] = useState<ProgressEvent | null>(null);

  useSocketEvent<ProgressEvent>('daily_analysis_progress', (evt) => {
    if (!evt) return;
    if (evt.phase === 'completed') {
      // Mantém 100% por 2s antes de limpar
      setProgress({ ...evt, percent: 100 });
      setTimeout(() => {
        setProgress(null);
        setRunning(false);
        loadRuns(1);
      }, 2000);
    } else {
      setProgress(evt);
    }
  });

  // ── Carregar horário ──
  useEffect(() => {
    (async () => {
      try {
        const res = await api.get<{ dailyAnalysisTime: string }>('/ai/daily-analysis/settings');
        const t = res.data.dailyAnalysisTime ?? '14:30';
        setTime(t);
        setSavedTime(t);
      } catch {
        // fallback
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // ── Carregar runs ──
  const loadRuns = useCallback(async (page: number) => {
    setRunsLoading(true);
    try {
      const res = await api.get<{
        data: RunSummary[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/ai/daily-analysis/runs?page=${page}&limit=10`);
      setRuns(res.data.data);
      setRunsTotal(res.data.total);
      setRunsPage(res.data.page);
      setRunsTotalPages(res.data.totalPages);
    } catch {
      // silent
    } finally {
      setRunsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRuns(1);
  }, [loadRuns]);

  // ── Expandir run (carregar itens) ──
  const toggleRun = useCallback(async (runId: string) => {
    if (expandedRunId === runId) {
      setExpandedRunId(null);
      setRunDetail(null);
      return;
    }

    setExpandedRunId(runId);
    setDetailLoading(true);
    setRunDetail(null);

    try {
      const res = await api.get<RunDetail>(`/ai/daily-analysis/runs/${runId}`);
      setRunDetail(res.data);
    } catch {
      setRunDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, [expandedRunId]);

  const showMessage = useCallback((type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 5000);
  }, []);

  // ── Salvar horário ──
  const handleSave = async () => {
    if (!/^\d{2}:\d{2}$/.test(time)) {
      showMessage('error', 'Formato inválido. Use HH:mm (ex: 14:30)');
      return;
    }
    const parts = time.split(':').map(Number);
    const h = parts[0] ?? -1;
    const m = parts[1] ?? -1;
    if (h < 0 || h > 23 || m < 0 || m > 59) {
      showMessage('error', 'Horário inválido.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.patch<{ dailyAnalysisTime: string }>('/ai/daily-analysis/settings', {
        dailyAnalysisTime: time,
      });
      setSavedTime(res.data.dailyAnalysisTime);
      showMessage('success', `Horário atualizado para ${res.data.dailyAnalysisTime} (BRT).`);
    } catch {
      showMessage('error', 'Erro ao salvar configuração.');
    } finally {
      setSaving(false);
    }
  };

  // ── Disparar manualmente ──
  const handleRunNow = async () => {
    setRunning(true);
    setMessage(null);
    try {
      const res = await api.post<{
        message: string;
        total: number;
        success: number;
        failed: number;
      }>('/ai/daily-analysis');

      if (res.data.failed > 0) {
        showMessage('error', `${res.data.success} de ${res.data.total} conversas analisadas. ${res.data.failed} falharam.`);
      } else {
        showMessage('success', `${res.data.success} conversa(s) analisada(s) com sucesso.`);
      }
      // Recarregar runs
      loadRuns(1);
    } catch {
      showMessage('error', 'Erro ao executar análise. Verifique se a IA está configurada.');
    } finally {
      setRunning(false);
    }
  };

  // ── Reanalisar item ──
  const handleReanalyze = async (itemId: string) => {
    setReanalyzingId(itemId);
    try {
      const res = await api.post<{ success: boolean; message: string }>(
        `/ai/daily-analysis/reanalyze/${itemId}`,
      );
      if (res.data.success) {
        // Recarregar detalhe do run
        if (expandedRunId) {
          const detail = await api.get<RunDetail>(`/ai/daily-analysis/runs/${expandedRunId}`);
          setRunDetail(detail.data);
        }
        // Recarregar lista de runs (totais podem ter mudado)
        loadRuns(runsPage);
      } else {
        showMessage('error', res.data.message);
      }
    } catch {
      showMessage('error', 'Erro ao reanalisar. Tente novamente.');
    } finally {
      setReanalyzingId(null);
    }
  };

  const hasChanges = time !== savedTime;

  if (!isAdmin) {
    return (
      <>
        <div className="p-6 max-w-2xl mx-auto">
          <p className="text-sm text-dark-text-muted">Acesso restrito a administradores.</p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="p-6 max-w-3xl mx-auto overflow-y-auto">
        {/* Header */}
        <div className="mb-6">
          <a
            href="/settings"
            className="text-xs text-dark-text/60 hover:text-dark-text flex items-center gap-1 mb-3 transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
            </svg>
            Configurações
          </a>
          <h1 className="text-xl font-semibold text-dark-text">Análise Diária com IA</h1>
          <p className="text-sm text-dark-text-muted mt-1">
            Configure o horário e acompanhe os logs de execução.
          </p>
        </div>

        {/* ═══ Card de configuração ═══ */}
        <div className="bg-dark-bg rounded-xl border border-dark-border p-5">
          {/* Horário */}
          <div className="mb-5">
            <label htmlFor="analysis-time" className="block text-sm font-medium text-dark-text-secondary mb-1.5">
              Horário da análise automática (BRT)
            </label>
            <div className="flex items-center gap-3">
              <input
                id="analysis-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                disabled={loading}
                className="w-36 px-3 py-2 bg-dark-bg-elevated border border-dark-border rounded-lg text-sm text-dark-text placeholder:text-dark-text-muted
                  focus:ring-2 focus:ring-dark-text/20 focus:border-dark-text transition-colors
                  disabled:opacity-50 disabled:bg-dark-bg"
              />
              <button
                onClick={handleSave}
                disabled={saving || !hasChanges || loading}
                className="px-4 py-2 bg-teal-400 text-white text-sm font-medium rounded-lg
                  hover:bg-teal-400/90 transition-colors
                  disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {saving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
            <p className="text-xs text-dark-text-muted mt-1.5">
              Atual: <span className="font-medium text-dark-text-secondary">{loading ? '...' : savedTime}</span> BRT.
            </p>
          </div>

          <div className="border-t border-dark-border my-5" />

          {/* Disparar manualmente */}
          <div>
            <h3 className="text-sm font-medium text-dark-text-secondary mb-1.5">Executar análise agora</h3>
            <p className="text-xs text-dark-text-muted mb-3">
              Dispara imediatamente para todas as conversas com mensagens de hoje.
            </p>
            <button
              onClick={handleRunNow}
              disabled={running}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg
                hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-wait"
            >
              {running ? (
                <>
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Processando...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.347a1.125 1.125 0 0 1 0 1.972l-11.54 6.347a1.125 1.125 0 0 1-1.667-.986V5.653Z" />
                  </svg>
                  Executar agora
                </>
              )}
            </button>
          </div>

          {/* Barra de progresso */}
          {(running || progress) && progress && (
            <div className="mt-4 bg-dark-bg border border-dark-border rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-dark-text-secondary">
                  {progress.phase === 'completed'
                    ? 'Concluído!'
                    : `Analisando: ${progress.contactName}`}
                </span>
                <span className="text-sm font-semibold text-dark-text">
                  {progress.percent}%
                </span>
              </div>

              {/* Barra */}
              <div className="w-full bg-dark-bg-elevated rounded-full h-3 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ease-out ${
                    progress.phase === 'completed' ? 'bg-emerald-500' : 'bg-teal-400'
                  }`}
                  style={{ width: `${progress.percent}%` }}
                />
              </div>

              <div className="flex items-center justify-between mt-2">
                <span className="text-xs text-dark-text-muted">
                  {progress.current} de {progress.total} conversa(s)
                </span>
                {progress.phase === 'completed' && (
                  <span className="text-xs text-dark-text-muted">
                    {progress.success ?? 0} ok, {progress.failed ?? 0} erro(s)
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Feedback */}
          {message && !progress && (
            <div
              className={`mt-4 px-3 py-2 rounded-lg text-sm ${
                message.type === 'success'
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : 'bg-red-500/10 text-red-400 border border-red-500/20'
              }`}
            >
              {message.text}
            </div>
          )}
        </div>

        {/* ═══ Logs de execução ═══ */}
        <div className="mt-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-dark-text">Logs de execução</h2>
            {runsTotal > 0 && (
              <span className="text-xs text-dark-text-muted">{runsTotal} execução(ões)</span>
            )}
          </div>

          {runsLoading && runs.length === 0 ? (
            <div className="bg-dark-bg rounded-xl border border-dark-border p-8 text-center">
              <svg className="w-5 h-5 animate-spin mx-auto text-dark-text-muted" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              <p className="text-sm text-dark-text-muted mt-2">Carregando logs...</p>
            </div>
          ) : runs.length === 0 ? (
            <div className="bg-dark-bg rounded-xl border border-dark-border p-8 text-center">
              <p className="text-sm text-dark-text-muted">Nenhuma execução registrada ainda.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {runs.map((run) => (
                <div key={run.id} className="bg-dark-bg rounded-xl border border-dark-border overflow-hidden">
                  {/* Run header (clicável) */}
                  <button
                    onClick={() => toggleRun(run.id)}
                    className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-dark-bg transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Chevron */}
                      <svg
                        className={`w-4 h-4 text-dark-text-muted transition-transform flex-shrink-0 ${
                          expandedRunId === run.id ? 'rotate-90' : ''
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={2}
                        stroke="currentColor"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                      </svg>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-dark-text">
                            {formatDate(run.startedAt)}
                          </span>
                          {statusBadge(run.status)}
                          <span className="text-xs text-dark-text-muted">
                            {run.trigger === 'cron' ? 'Automático' : 'Manual'}
                          </span>
                        </div>
                        <p className="text-xs text-dark-text-muted mt-0.5">
                          {run.total} conversa(s) — {run.success} ok, {run.failed} erro(s)
                        </p>
                      </div>
                    </div>

                    {/* Indicadores visuais compactos */}
                    <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                      {run.success > 0 && (
                        <span className="flex items-center gap-0.5 text-xs text-emerald-400">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                          </svg>
                          {run.success}
                        </span>
                      )}
                      {run.failed > 0 && (
                        <span className="flex items-center gap-0.5 text-xs text-red-500">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                          </svg>
                          {run.failed}
                        </span>
                      )}
                    </div>
                  </button>

                  {/* Run detail (expandido) */}
                  {expandedRunId === run.id && (
                    <div className="border-t border-dark-border bg-dark-bg/50">
                      {detailLoading ? (
                        <div className="px-4 py-6 text-center">
                          <svg className="w-4 h-4 animate-spin mx-auto text-dark-text-muted" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                        </div>
                      ) : runDetail && runDetail.items.length > 0 ? (
                        <div className="divide-y divide-white/[0.06]">
                          {runDetail.items.map((item) => (
                            <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  {/* Ícone status */}
                                  {item.status === 'success' ? (
                                    <svg className="w-4 h-4 text-emerald-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                    </svg>
                                  ) : item.status === 'error' ? (
                                    <svg className="w-4 h-4 text-red-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
                                    </svg>
                                  ) : (
                                    <svg className="w-4 h-4 text-dark-text-muted flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                    </svg>
                                  )}

                                  <span className="text-sm text-dark-text truncate font-medium">
                                    {item.contactName}
                                  </span>
                                </div>

                                {/* Erro */}
                                {item.status === 'error' && item.errorMessage && (
                                  <p className="text-xs text-red-500 mt-1 ml-6 line-clamp-2">
                                    {item.errorMessage}
                                  </p>
                                )}
                              </div>

                              {/* Botão reanalisar (só para erros) */}
                              {item.status === 'error' && (
                                <button
                                  onClick={() => handleReanalyze(item.id)}
                                  disabled={reanalyzingId === item.id}
                                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg
                                    bg-teal-400/10 text-dark-text hover:bg-teal-400/20 transition-colors
                                    disabled:opacity-50 disabled:cursor-wait flex-shrink-0"
                                >
                                  {reanalyzingId === item.id ? (
                                    <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                    </svg>
                                  ) : (
                                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
                                    </svg>
                                  )}
                                  Reanalisar
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="px-4 py-4 text-center">
                          <p className="text-xs text-dark-text-muted">Nenhum item registrado.</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {/* Paginação */}
              {runsTotalPages > 1 && (
                <div className="flex items-center justify-center gap-2 pt-2">
                  <button
                    onClick={() => loadRuns(runsPage - 1)}
                    disabled={runsPage <= 1 || runsLoading}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-dark-border
                      hover:bg-dark-bg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Anterior
                  </button>
                  <span className="text-xs text-dark-text-muted">
                    {runsPage} de {runsTotalPages}
                  </span>
                  <button
                    onClick={() => loadRuns(runsPage + 1)}
                    disabled={runsPage >= runsTotalPages || runsLoading}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-dark-border
                      hover:bg-dark-bg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Próxima
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Info box */}
        <div className="mt-6 bg-blue-500/10 border border-blue-500/20 rounded-xl p-4">
          <div className="flex gap-2">
            <svg className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
            </svg>
            <div className="text-xs text-blue-400 leading-relaxed">
              <p className="font-medium mb-1">Como funciona</p>
              <ul className="space-y-0.5 list-disc list-inside text-blue-400">
                <li>No horário configurado, a IA analisa todas as conversas com mensagens do dia</li>
                <li>Cada análise é salva automaticamente no histórico da conversa</li>
                <li>Ao concluir, administradores recebem uma notificação em tempo real</li>
                <li>Itens com erro podem ser reanalisados individualmente clicando no log</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
