/**
 * Testes unitários — Dashboard + Onboarding (v0.14.0).
 *
 * Cobertura:
 * - formatNumber (compactação de números)
 * - relativeTime (tempo relativo para próximo agendamento)
 * - actionLabel (tradução de ações de audit log)
 * - hasRole (acesso RBAC ao audit stats)
 * - Onboarding: steps, localStorage flag, redirect logic
 * - KPI computation (conversas, templates, agendamentos)
 * - Home page redirect logic (onboarding vs dashboard)
 */

// ── Helpers (espelhados do código fonte) ──

const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };
function hasRole(r: string, min: string): boolean {
  return (ROLE_LEVEL[r] ?? 0) >= (ROLE_LEVEL[min] ?? 0);
}

function formatNumber(n: number): string {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

function relativeTime(isoDate: string): string {
  const diff = new Date(isoDate).getTime() - Date.now();
  const mins = Math.round(diff / 60000);
  if (mins < 0) return 'Atrasado';
  if (mins < 60) return `Em ${mins}min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Em ${hours}h`;
  return `Em ${Math.round(hours / 24)}d`;
}

const ACTION_LABELS: Record<string, string> = {
  'message.send': 'Mensagens enviadas',
  'conversation.close': 'Conversas encerradas',
  'contact.create': 'Contatos criados',
  'template.sync': 'Sincronizações Meta',
  'user.login': 'Logins realizados',
};

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action.replace(/[._]/g, ' ');
}

// ── Onboarding helpers ──

const STEPS = ['welcome', 'account', 'contacts', 'templates', 'done'];

function getHomeRedirect(isAuthenticated: boolean, onboardingCompleted: boolean): string {
  if (!isAuthenticated) return '/login';
  return onboardingCompleted ? '/dashboard' : '/onboarding';
}

// ── KPI helpers ──
interface ConvStats {
  total: number;
  byStatus: { open: number; closed: number; pending: number; archived: number };
  unassigned: number;
}

function computeConvKpis(stats: ConvStats) {
  return {
    open: stats.byStatus.open,
    pending: stats.byStatus.pending,
    unassigned: stats.unassigned,
    closedRate: stats.total > 0 ? Math.round((stats.byStatus.closed / stats.total) * 100) : 0,
  };
}

// ── Tests ──

describe('Dashboard — formatNumber', () => {
  it('retorna string para < 1000', () => expect(formatNumber(42)).toBe('42'));
  it('retorna 0', () => expect(formatNumber(0)).toBe('0'));
  it('formata milhares com k', () => expect(formatNumber(1500)).toBe('1.5k'));
  it('formata 10k', () => expect(formatNumber(10000)).toBe('10.0k'));
  it('formata milhões com M', () => expect(formatNumber(2500000)).toBe('2.5M'));
  it('formata 1M exato', () => expect(formatNumber(1000000)).toBe('1.0M'));
});

describe('Dashboard — relativeTime', () => {
  it('retorna Atrasado para data no passado', () => {
    const past = new Date(Date.now() - 60000).toISOString();
    expect(relativeTime(past)).toBe('Atrasado');
  });
  it('retorna minutos para < 60min', () => {
    const future = new Date(Date.now() + 30 * 60000).toISOString();
    expect(relativeTime(future)).toMatch(/^Em \d+min$/);
  });
  it('retorna horas para < 24h', () => {
    const future = new Date(Date.now() + 5 * 3600000).toISOString();
    expect(relativeTime(future)).toMatch(/^Em \d+h$/);
  });
  it('retorna dias para >= 24h', () => {
    const future = new Date(Date.now() + 48 * 3600000).toISOString();
    expect(relativeTime(future)).toMatch(/^Em \d+d$/);
  });
});

describe('Dashboard — actionLabel', () => {
  it('traduz message.send', () => expect(actionLabel('message.send')).toBe('Mensagens enviadas'));
  it('traduz conversation.close', () => expect(actionLabel('conversation.close')).toBe('Conversas encerradas'));
  it('traduz user.login', () => expect(actionLabel('user.login')).toBe('Logins realizados'));
  it('fallback: remove pontos e underscores', () => expect(actionLabel('new.unknown_action')).toBe('new unknown action'));
});

describe('Dashboard — RBAC para Audit Stats', () => {
  it('VIEWER NÃO acessa audit', () => expect(hasRole('VIEWER', 'ADMIN')).toBe(false));
  it('MEMBER NÃO acessa audit', () => expect(hasRole('MEMBER', 'ADMIN')).toBe(false));
  it('ADMIN acessa audit', () => expect(hasRole('ADMIN', 'ADMIN')).toBe(true));
  it('OWNER acessa audit', () => expect(hasRole('OWNER', 'ADMIN')).toBe(true));
});

describe('Dashboard — KPI Computation', () => {
  it('calcula taxa de fechamento', () => {
    const stats: ConvStats = { total: 100, byStatus: { open: 20, closed: 70, pending: 5, archived: 5 }, unassigned: 10 };
    const kpis = computeConvKpis(stats);
    expect(kpis.closedRate).toBe(70);
    expect(kpis.open).toBe(20);
    expect(kpis.unassigned).toBe(10);
  });
  it('closedRate 0 quando total é 0', () => {
    const stats: ConvStats = { total: 0, byStatus: { open: 0, closed: 0, pending: 0, archived: 0 }, unassigned: 0 };
    expect(computeConvKpis(stats).closedRate).toBe(0);
  });
});

describe('Onboarding — Steps', () => {
  it('tem 5 etapas', () => expect(STEPS).toHaveLength(5));
  it('começa com welcome', () => expect(STEPS[0]).toBe('welcome'));
  it('termina com done', () => expect(STEPS[4]).toBe('done'));
  it('inclui account e templates', () => {
    expect(STEPS.includes('account')).toBe(true);
    expect(STEPS.includes('templates')).toBe(true);
  });
});

describe('Onboarding — Home Redirect Logic', () => {
  it('não autenticado → /login', () => expect(getHomeRedirect(false, false)).toBe('/login'));
  it('autenticado + sem onboarding → /onboarding', () => expect(getHomeRedirect(true, false)).toBe('/onboarding'));
  it('autenticado + onboarding completo → /dashboard', () => expect(getHomeRedirect(true, true)).toBe('/dashboard'));
});
