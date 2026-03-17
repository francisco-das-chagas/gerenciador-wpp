/**
 * Configurações — Hub central Bento Grid.
 */
'use client';

import { useMemo } from 'react';
import { useAuth } from '../../../lib/auth/auth-context';

const SECTIONS = [
  {
    title: 'Templates',
    description: 'Gerencie modelos de mensagens para envio rápido.',
    href: '/templates',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  },
  {
    title: 'Agendamentos',
    description: 'Agende mensagens para envio automático.',
    href: '/scheduling',
    icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    title: 'Contas WhatsApp',
    description: 'Conecte e gerencie suas contas Z-API.',
    href: '/settings/whatsapp-accounts',
    icon: 'M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z',
  },
  {
    title: 'Análise Diária com IA',
    description: 'Configure o horário da análise automática de conversas.',
    href: '/settings/daily-analysis',
    icon: 'M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z',
    adminOnly: true,
  },
];

export default function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = user && ['OWNER', 'ADMIN'].includes(user.role);

  const visibleSections = useMemo(
    () => SECTIONS.filter((s) => !s.adminOnly || isAdmin),
    [isAdmin],
  );

  return (
    <>
      <div className="p-5 max-w-4xl mx-auto">
        <h1 className="text-xl font-bold text-dark-text tracking-tight mb-5">Configurações</h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleSections.map((s, i) => (
            <a
              key={s.href}
              href={s.href}
              className="dark-card p-5 flex flex-col gap-3 group opacity-0 animate-bento-in"
              style={{ animationDelay: `${i * 0.06}s` }}
            >
              <div
                className="knob w-10 h-10"
              >
                <svg
                  width="18" height="18" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
                  className="text-dark-text"
                >
                  <path d={s.icon} />
                </svg>
              </div>
              <div>
                <h2 className="text-sm font-semibold text-dark-text group-hover:text-teal-400 transition-colors duration-200">
                  {s.title}
                </h2>
                <p className="text-xs text-dark-text-secondary mt-1 leading-relaxed">{s.description}</p>
              </div>
            </a>
          ))}
        </div>
      </div>
    </>
  );
}
