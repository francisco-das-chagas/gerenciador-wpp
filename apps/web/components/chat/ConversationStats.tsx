/**
 * ConversationStats — KPIs in dark cards.
 */
'use client';

import { useState, useEffect } from 'react';
import { api } from '../../lib/api';

interface Stats {
  total: number;
  byStatus: {
    open: number;
    closed: number;
    pending: number;
    archived: number;
  };
  unassigned: number;
}

const STAT_CARDS = [
  { key: 'total', label: 'Total', accent: false },
  { key: 'open', label: 'Abertas', accent: false },
  { key: 'pending', label: 'Pendentes', accent: true },
  { key: 'closed', label: 'Fechadas', accent: false },
  { key: 'unassigned', label: 'Sem Atendente', accent: true },
] as const;

export default function ConversationStats() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    api
      .get<Stats>('/conversations/stats')
      .then((res) => setStats(res.data))
      .catch(console.error);
  }, []);

  if (!stats) {
    return (
      <div className="grid grid-cols-5 gap-3 p-3">
        {STAT_CARDS.map((card) => (
          <div
            key={card.key}
            className="animate-pulse rounded-2xl h-[72px]"
            style={{ background: 'rgba(255, 255, 255, 0.03)' }}
          />
        ))}
      </div>
    );
  }

  function getValue(key: string): number {
    if (key === 'total') return stats!.total;
    if (key === 'unassigned') return stats!.unassigned;
    return (stats!.byStatus as Record<string, number>)[key] ?? 0;
  }

  return (
    <div className="grid grid-cols-5 gap-3 p-3">
      {STAT_CARDS.map((card, i) => (
        <div
          key={card.key}
          className="dark-card px-4 py-3 opacity-0 animate-bento-in"
          style={{ animationDelay: `${i * 0.04}s` }}
        >
          <p className={`text-xl font-bold tabular-nums ${card.accent ? 'text-teal-400' : 'text-dark-text'}`}>
            {getValue(card.key)}
          </p>
          <p className="text-[11px] font-medium text-dark-text-secondary uppercase tracking-wider mt-0.5">
            {card.label}
          </p>
        </div>
      ))}
    </div>
  );
}
