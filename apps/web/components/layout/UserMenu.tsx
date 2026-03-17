/**
 * UserMenu — Dark premium user menu with glass dropdown.
 */
'use client';

import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../lib/auth/auth-context';

const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Proprietario',
  ADMIN: 'Administrador',
  MEMBER: 'Membro',
  VIEWER: 'Visualizador',
};

export default function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!user) return null;

  const initials = user.name
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="relative flex items-center gap-3" ref={menuRef}>
      {/* Notification bell */}
      <button className="relative p-2 rounded-xl text-dark-text-secondary hover:text-dark-text hover:bg-white/[0.04] transition-all">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
      </button>

      {/* User button */}
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl transition-all duration-200
                   hover:bg-white/[0.04]"
      >
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold"
          style={{
            background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.2) 0%, rgba(20, 184, 166, 0.1) 100%)',
            color: 'var(--teal-light)',
            border: '1px solid rgba(20, 184, 166, 0.2)',
          }}
        >
          {initials}
        </div>
        <div className="text-left hidden sm:block">
          <p className="text-sm font-medium text-dark-text leading-tight">
            {user.name}
          </p>
        </div>
        <svg
          width="14" height="14" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2"
          className={`text-dark-text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {/* Dropdown */}
      {open && (
        <div
          className="absolute right-0 top-full mt-2 w-60 rounded-2xl py-1.5 z-50 animate-scale-in"
          style={{
            background: 'rgba(17, 27, 46, 0.95)',
            backdropFilter: 'blur(20px) saturate(150%)',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(255, 255, 255, 0.06)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
          }}
        >
          {/* Info */}
          <div className="px-4 py-3" style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <p className="text-sm font-semibold text-dark-text">{user.name}</p>
            <p className="text-xs text-dark-text-secondary truncate mt-0.5">{user.email}</p>
            <span className="badge-teal text-[10px] mt-1.5">{ROLE_LABELS[user.role] ?? user.role}</span>
          </div>

          {/* Links */}
          <nav className="py-1">
            {[
              { label: 'Dashboard', href: '/dashboard' },
              { label: 'Conversas', href: '/chat' },
              { label: 'Agendamentos', href: '/scheduling' },
              { label: 'Contatos', href: '/contacts' },
              { label: 'Templates HSM', href: '/templates' },
              { label: 'Contas WhatsApp', href: '/settings/whatsapp-accounts' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="block px-4 py-2 text-sm text-dark-text-secondary hover:text-dark-text
                           hover:bg-white/[0.04] transition-colors duration-150 rounded-lg mx-1.5"
                onClick={() => setOpen(false)}
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Logout */}
          <div className="py-1" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <button
              onClick={() => {
                setOpen(false);
                logout();
              }}
              className="w-full text-left px-4 py-2 text-sm text-red-400
                         hover:bg-red-400/[0.06] transition-colors duration-150 rounded-lg mx-1.5"
              style={{ width: 'calc(100% - 12px)' }}
            >
              Sair da conta
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
