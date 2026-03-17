/**
 * DailyAnalysisNotification — Toast Dark Premium Theme com glass effect.
 */
'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useSocketEvent } from '../../lib/hooks/use-socket';
import { useAuth } from '../../lib/auth/auth-context';

interface DailyAnalysisPayload {
  type: 'daily_analysis_complete' | 'daily_analysis_complete_with_errors' | 'daily_analysis_error';
  message: string;
  total?: number;
  success?: number;
  failed?: number;
  errors?: string[];
  organizationName?: string;
  timestamp?: string;
}

interface Toast {
  id: string;
  payload: DailyAnalysisPayload;
  visible: boolean;
}

const ADMIN_ROLES = ['OWNER', 'ADMIN'];
const AUTO_DISMISS_MS = 15_000;
const ERROR_DISMISS_MS = 30_000;

export function DailyAnalysisNotification() {
  const { user } = useAuth();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<string, NodeJS.Timeout>>(new Map());

  const isAdmin = user && ADMIN_ROLES.includes(user.role);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) =>
      prev.map((t) => (t.id === id ? { ...t, visible: false } : t)),
    );
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 300);
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const handleNotification = useCallback(
    (payload: DailyAnalysisPayload) => {
      if (!isAdmin) return;

      const id = `da-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, payload, visible: true }]);

      const ms = payload.type === 'daily_analysis_complete' ? AUTO_DISMISS_MS : ERROR_DISMISS_MS;
      const timer = setTimeout(() => dismissToast(id), ms);
      timersRef.current.set(id, timer);
    },
    [isAdmin, dismissToast],
  );

  useSocketEvent<DailyAnalysisPayload>('daily_analysis_notification', handleNotification);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timer) => clearTimeout(timer));
    };
  }, []);

  if (!isAdmin || toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-3 max-w-sm">
      {toasts.map((toast) => (
        <ToastCard
          key={toast.id}
          toast={toast}
          onDismiss={() => dismissToast(toast.id)}
        />
      ))}
    </div>
  );
}

function ToastCard({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const { payload, visible } = toast;

  const isError =
    payload.type === 'daily_analysis_error' ||
    payload.type === 'daily_analysis_complete_with_errors';

  return (
    <div
      className={`rounded-2xl p-4 transition-all duration-300 ease-bento
        ${visible ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-8'}`}
      style={{
        background: 'rgba(30, 41, 59, 0.95)',
        backdropFilter: 'blur(20px) saturate(180%)',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.25), 0 2px 8px rgba(0, 0, 0, 0.15)',
        border: `1px solid ${isError ? 'rgba(20, 184, 166, 0.12)' : 'rgba(255, 255, 255, 0.06)'}`,
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="knob w-7 h-7 flex-shrink-0"
            style={isError
              ? { background: 'linear-gradient(180deg, rgba(249,240,241,0.95) 0%, rgba(249,235,237,0.90) 100%)' }
              : { background: 'linear-gradient(180deg, rgba(240,253,244,0.95) 0%, rgba(220,252,231,0.90) 100%)' }
            }
          >
            {isError ? (
              <svg className="w-3.5 h-3.5 text-teal-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5 text-emerald-600" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
              </svg>
            )}
          </span>
          <span className="text-sm font-semibold text-dark-text">
            Análise Diária com IA
          </span>
        </div>

        <button
          onClick={onDismiss}
          className="knob w-6 h-6 flex-shrink-0"
        >
          <svg className="w-3 h-3 text-dark-text-secondary" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <p className="text-xs mt-2 text-dark-text/70 leading-relaxed">
        {payload.message}
      </p>

      {/* Stats */}
      {payload.total != null && (
        <div className="flex gap-3 mt-2 text-[11px]">
          <span className="text-dark-text-secondary">Total: {payload.total}</span>
          {payload.success != null && (
            <span className="text-emerald-600 font-medium">{payload.success} ok</span>
          )}
          {(payload.failed ?? 0) > 0 && (
            <span className="text-teal-400 font-medium">{payload.failed} erros</span>
          )}
        </div>
      )}

      {/* Error details */}
      {payload.errors && payload.errors.length > 0 && (
        <ErrorDetails errors={payload.errors} />
      )}
    </div>
  );
}

function ErrorDetails({ errors }: { errors: string[] }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="mt-2">
      <button
        onClick={() => setExpanded(!expanded)}
        className="text-[11px] text-teal-400 hover:text-teal-500 font-medium flex items-center gap-1 transition-colors"
      >
        <svg
          className={`w-3 h-3 transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`}
          fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
        </svg>
        Ver {errors.length} erro(s)
      </button>

      {expanded && (
        <ul className="mt-1.5 space-y-1 max-h-32 overflow-y-auto">
          {errors.map((err, i) => (
            <li
              key={i}
              className="text-[11px] text-teal-400/80 rounded-lg px-2 py-1 break-words"
              style={{ background: 'rgba(20, 184, 166, 0.06)' }}
            >
              {err}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
