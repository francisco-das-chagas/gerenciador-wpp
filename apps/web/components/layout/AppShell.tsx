/**
 * AppShell — Dark sidebar layout for protected pages.
 *
 * Vertical sidebar with icon navigation + content area.
 * Design inspired by dark premium chat interfaces.
 */
'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import ProtectedRoute from '../../lib/auth/protected-route';
import { useAuth } from '../../lib/auth/auth-context';
import UserMenu from './UserMenu';

/* ── SVG icon helper ─────────────────────────────────────── */
function NavIcon({ d, ...props }: { d: string } & React.SVGProps<SVGSVGElement>) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d={d} />
    </svg>
  );
}

/* ── Icons ────────────────────────────────────────────────── */
const ICONS = {
  dashboard: <NavIcon d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h4" />,
  chat:      <NavIcon d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />,
  contacts:  <NavIcon d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />,
  settings:  <NavIcon d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z" />,
  admin:     <NavIcon d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />,
  analyses:  <NavIcon d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />,
  help:      <NavIcon d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />,
  logout:    <NavIcon d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />,
};

/* ── Props ──────────────────────────────────────────────────── */
interface AppShellProps {
  children: React.ReactNode;
  minRole?: 'VIEWER' | 'MEMBER' | 'ADMIN' | 'OWNER';
}

export default function AppShell({ children, minRole }: AppShellProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();

  const isAdmin = user?.role === 'ADMIN' || user?.role === 'OWNER';

  const settingsPaths = ['/templates', '/scheduling', '/settings'];

  function NavLink({ label, href, icon, activePaths }: {
    label: string;
    href: string;
    icon: React.ReactNode;
    activePaths?: string[];
  }) {
    const isActive = activePaths
      ? activePaths.some((p) => pathname?.startsWith(p))
      : pathname?.startsWith(href);

    return (
      <Link
        href={href}
        title={label}
        className={`
          group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
          transition-all duration-200 w-full
          ${isActive
            ? 'text-teal-400 bg-teal-400/[0.08]'
            : 'text-dark-text-secondary hover:text-dark-text hover:bg-white/[0.04]'
          }
        `}
      >
        <span className={`flex-shrink-0 transition-transform duration-200 ${!isActive ? 'group-hover:scale-110' : ''}`}>
          {icon}
        </span>
        <span className="hidden lg:inline truncate">{label}</span>

        {isActive && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-5 rounded-r-full bg-teal-400" />
        )}
      </Link>
    );
  }

  return (
    <ProtectedRoute minRole={minRole}>
      <div className="flex h-screen bg-dark-bg">
        {/* ═══ Sidebar ═══ */}
        <aside
          className="flex flex-col w-16 lg:w-56 flex-shrink-0 border-r py-4 z-20"
          style={{
            background: 'var(--dark-bg)',
            borderColor: 'var(--border)',
          }}
        >
          {/* Logo */}
          <Link href="/dashboard" className="flex items-center gap-2.5 px-3 mb-6 group">
            <div className="w-10 h-10 rounded-xl overflow-hidden flex-shrink-0 transition-transform duration-200 group-hover:scale-105"
                 style={{ boxShadow: '0 2px 8px rgba(20, 184, 166, 0.15)' }}>
              <img src="/logo-atlas-chat.svg" alt="Atlas Chat" className="w-full h-full object-contain" />
            </div>
            <div className="hidden lg:flex items-baseline gap-1">
              <span className="text-base font-bold text-dark-text tracking-wider">ATLAS</span>
              <span className="text-base font-semibold text-teal-400">CHAT</span>
            </div>
          </Link>

          {/* Navigation */}
          <nav className="flex-1 flex flex-col gap-1 px-2 overflow-y-auto">
            <NavLink label="Dashboard" href="/dashboard" icon={ICONS.dashboard} />
            <NavLink label="Chat" href="/chat" icon={ICONS.chat} />
            <NavLink label="Contatos" href="/contacts" icon={ICONS.contacts} />
            <NavLink label="Analises" href="/analyses" icon={ICONS.analyses} />
            <NavLink label="Configuracoes" href="/settings" icon={ICONS.settings} activePaths={settingsPaths} />
            {isAdmin && (
              <NavLink label="Admin" href="/admin" icon={ICONS.admin} />
            )}

            <div className="divider-satin my-3" />

            <NavLink label="Ajuda" href="#" icon={ICONS.help} />
          </nav>

          {/* Bottom section */}
          <div className="px-2 pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
            {/* User info */}
            <div className="flex items-center gap-2.5 px-3 py-2 mb-1">
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold"
                   style={{
                     background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.2) 0%, rgba(20, 184, 166, 0.1) 100%)',
                     color: 'var(--teal-light)',
                     border: '1px solid rgba(20, 184, 166, 0.2)',
                   }}>
                {user?.name
                  ?.split(' ')
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase() ?? '?'}
              </div>
              <div className="hidden lg:block min-w-0">
                <p className="text-sm font-medium text-dark-text truncate">{user?.name}</p>
              </div>
            </div>

            {/* Logout */}
            <button
              onClick={logout}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium w-full
                         text-dark-text-muted hover:text-red-400 hover:bg-red-400/[0.06] transition-all duration-200"
            >
              {ICONS.logout}
              <span className="hidden lg:inline">Sair</span>
            </button>
          </div>
        </aside>

        {/* ═══ Main Content ═══ */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top bar */}
          <header
            className="flex items-center justify-between px-5 py-3 flex-shrink-0 z-10"
            style={{
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div />
            <UserMenu />
          </header>

          {/* Content */}
          <main className="flex-1 flex flex-col overflow-hidden bg-dark-bg-elevated">
            {children}
          </main>
        </div>
      </div>
    </ProtectedRoute>
  );
}
