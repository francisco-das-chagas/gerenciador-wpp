/**
 * Testes unitários — Página de Templates HSM (/templates).
 *
 * Cobertura:
 * - Role-based access (VIEWER, MEMBER, ADMIN)
 * - Template name validation (regex)
 * - Status badge mapping
 * - Category label mapping
 * - Quality score badge
 * - Component rendering helpers
 * - Language validation
 * - Create form payload building
 * - Sync result parsing
 */

// ── Role helpers ──
const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };
function hasRole(r: string, min: string): boolean {
  return (ROLE_LEVEL[r] ?? 0) >= (ROLE_LEVEL[min] ?? 0);
}

// ── Template name validation ──
function validateTemplateName(name: string): string | null {
  if (!name) return 'Nome do template é obrigatório.';
  if (!/^[a-z][a-z0-9_]*$/.test(name)) return 'Nome: apenas letras minúsculas, números e underscores, iniciando com letra.';
  if (name.length > 512) return 'Nome não pode exceder 512 caracteres.';
  return null;
}

// ── Language validation ──
function validateLanguage(lang: string): boolean {
  return /^[a-z]{2}(_[A-Z]{2})?$/.test(lang);
}

// ── Status badge ──
const STATUS_BADGE: Record<string, { label: string; bg: string; text: string }> = {
  APPROVED:  { label: 'Aprovado',   bg: 'bg-green-100',  text: 'text-green-700' },
  PENDING:   { label: 'Pendente',   bg: 'bg-yellow-100', text: 'text-yellow-700' },
  REJECTED:  { label: 'Rejeitado',  bg: 'bg-red-100',    text: 'text-red-700' },
  PAUSED:    { label: 'Pausado',    bg: 'bg-gray-100',   text: 'text-gray-600' },
  DISABLED:  { label: 'Desativado', bg: 'bg-gray-100',   text: 'text-gray-500' },
  IN_APPEAL: { label: 'Em Recurso', bg: 'bg-orange-100', text: 'text-orange-700' },
};

function getStatusLabel(status: string): string {
  return STATUS_BADGE[status]?.label ?? status;
}

// ── Category label ──
const CATEGORY_LABEL: Record<string, string> = {
  UTILITY: 'Utilidade',
  MARKETING: 'Marketing',
  AUTHENTICATION: 'Autenticação',
};

// ── Quality score ──
const QUALITY_BADGE: Record<string, { label: string; color: string }> = {
  GREEN:   { label: '● Verde',    color: 'text-green-600' },
  YELLOW:  { label: '● Amarelo',  color: 'text-yellow-600' },
  RED:     { label: '● Vermelho', color: 'text-red-600' },
  UNKNOWN: { label: '● N/D',      color: 'text-gray-400' },
};

function getQualityLabel(score: string | null): string {
  return QUALITY_BADGE[score ?? 'UNKNOWN']?.label ?? '● N/D';
}

// ── Component builder ──
interface TemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: string;
  text?: string;
  buttons?: Array<{ type: string; text: string }>;
}

function buildComponents(header: string, body: string, footer: string): TemplateComponent[] {
  const components: TemplateComponent[] = [];
  if (header.trim()) components.push({ type: 'HEADER', format: 'TEXT', text: header.trim() });
  components.push({ type: 'BODY', text: body.trim() });
  if (footer.trim()) components.push({ type: 'FOOTER', text: footer.trim() });
  return components;
}

// ── Sync result ──
interface SyncResult {
  whatsappAccountId: string;
  total: number;
  created: number;
  updated: number;
  removed: number;
  errors: string[];
}

function syncResultSummary(results: SyncResult[]): { totalSynced: number; totalErrors: number } {
  return results.reduce(
    (acc, r) => ({
      totalSynced: acc.totalSynced + r.created + r.updated,
      totalErrors: acc.totalErrors + r.errors.length,
    }),
    { totalSynced: 0, totalErrors: 0 },
  );
}

// ── Meta status mapping ──
function mapMetaStatus(metaStatus: string): string {
  const map: Record<string, string> = {
    APPROVED: 'APPROVED',
    PENDING: 'PENDING',
    REJECTED: 'REJECTED',
    PAUSED: 'PAUSED',
    DISABLED: 'DISABLED',
    IN_APPEAL: 'IN_APPEAL',
    PENDING_DELETION: 'DISABLED',
  };
  return map[metaStatus] ?? 'PENDING';
}

// ── Tests ──────────────────────────────────

describe('Templates — Role-based Access', () => {
  it('VIEWER pode visualizar templates', () => expect(hasRole('VIEWER', 'VIEWER')).toBe(true));
  it('VIEWER NÃO pode criar templates', () => expect(hasRole('VIEWER', 'ADMIN')).toBe(false));
  it('MEMBER NÃO pode criar templates', () => expect(hasRole('MEMBER', 'ADMIN')).toBe(false));
  it('ADMIN pode criar, sincronizar e excluir', () => expect(hasRole('ADMIN', 'ADMIN')).toBe(true));
  it('OWNER pode tudo', () => {
    expect(hasRole('OWNER', 'VIEWER')).toBe(true);
    expect(hasRole('OWNER', 'ADMIN')).toBe(true);
  });
});

describe('Templates — Name Validation', () => {
  it('aceita nome válido', () => expect(validateTemplateName('order_confirmation')).toBeNull());
  it('aceita nome com números', () => expect(validateTemplateName('template123')).toBeNull());
  it('rejeita vazio', () => expect(validateTemplateName('')).toBe('Nome do template é obrigatório.'));
  it('rejeita iniciar com número', () => {
    expect(validateTemplateName('123abc')).toBe('Nome: apenas letras minúsculas, números e underscores, iniciando com letra.');
  });
  it('rejeita maiúsculas', () => {
    expect(validateTemplateName('OrderConfirm')).toBe('Nome: apenas letras minúsculas, números e underscores, iniciando com letra.');
  });
  it('rejeita espaços', () => {
    expect(validateTemplateName('order confirm')).toBe('Nome: apenas letras minúsculas, números e underscores, iniciando com letra.');
  });
  it('rejeita caracteres especiais', () => {
    expect(validateTemplateName('order-confirm')).toBe('Nome: apenas letras minúsculas, números e underscores, iniciando com letra.');
  });
});

describe('Templates — Language Validation', () => {
  it('aceita pt_BR', () => expect(validateLanguage('pt_BR')).toBe(true));
  it('aceita en_US', () => expect(validateLanguage('en_US')).toBe(true));
  it('aceita es (sem região)', () => expect(validateLanguage('es')).toBe(true));
  it('rejeita formato inválido', () => expect(validateLanguage('pt-BR')).toBe(false));
  it('rejeita vazio', () => expect(validateLanguage('')).toBe(false));
});

describe('Templates — Status Badge Mapping', () => {
  it('APPROVED → Aprovado', () => expect(getStatusLabel('APPROVED')).toBe('Aprovado'));
  it('PENDING → Pendente', () => expect(getStatusLabel('PENDING')).toBe('Pendente'));
  it('REJECTED → Rejeitado', () => expect(getStatusLabel('REJECTED')).toBe('Rejeitado'));
  it('IN_APPEAL → Em Recurso', () => expect(getStatusLabel('IN_APPEAL')).toBe('Em Recurso'));
  it('desconhecido → retorna raw', () => expect(getStatusLabel('XYZ')).toBe('XYZ'));
});

describe('Templates — Category Labels', () => {
  it('UTILITY → Utilidade', () => expect(CATEGORY_LABEL['UTILITY']).toBe('Utilidade'));
  it('MARKETING → Marketing', () => expect(CATEGORY_LABEL['MARKETING']).toBe('Marketing'));
  it('AUTHENTICATION → Autenticação', () => expect(CATEGORY_LABEL['AUTHENTICATION']).toBe('Autenticação'));
});

describe('Templates — Quality Score Badge', () => {
  it('GREEN → Verde', () => expect(getQualityLabel('GREEN')).toBe('● Verde'));
  it('YELLOW → Amarelo', () => expect(getQualityLabel('YELLOW')).toBe('● Amarelo'));
  it('RED → Vermelho', () => expect(getQualityLabel('RED')).toBe('● Vermelho'));
  it('null → N/D', () => expect(getQualityLabel(null)).toBe('● N/D'));
});

describe('Templates — Component Builder', () => {
  it('gera apenas body quando header e footer vazios', () => {
    const c = buildComponents('', 'Olá {{1}}', '');
    expect(c).toHaveLength(1);
    expect(c[0].type).toBe('BODY');
  });

  it('inclui header, body e footer', () => {
    const c = buildComponents('Cabeçalho', 'Corpo {{1}}', 'Rodapé');
    expect(c).toHaveLength(3);
    expect(c[0].type).toBe('HEADER');
    expect(c[1].type).toBe('BODY');
    expect(c[2].type).toBe('FOOTER');
  });

  it('header recebe format TEXT', () => {
    const c = buildComponents('Header', 'Body', '');
    expect(c[0].format).toBe('TEXT');
  });

  it('trim de espaços nos textos', () => {
    const c = buildComponents('  Header  ', '  Body  ', '  Footer  ');
    expect(c[0].text).toBe('Header');
    expect(c[1].text).toBe('Body');
    expect(c[2].text).toBe('Footer');
  });
});

describe('Templates — Sync Result Summary', () => {
  it('agrega resultados de múltiplas contas', () => {
    const results: SyncResult[] = [
      { whatsappAccountId: 'a1', total: 10, created: 3, updated: 2, removed: 1, errors: [] },
      { whatsappAccountId: 'a2', total: 5, created: 1, updated: 0, removed: 0, errors: ['Err1'] },
    ];
    const summary = syncResultSummary(results);
    expect(summary.totalSynced).toBe(6); // 3+2+1+0
    expect(summary.totalErrors).toBe(1);
  });

  it('zero quando array vazio', () => {
    const summary = syncResultSummary([]);
    expect(summary.totalSynced).toBe(0);
    expect(summary.totalErrors).toBe(0);
  });
});

describe('Templates — Meta Status Mapping', () => {
  it('APPROVED → APPROVED', () => expect(mapMetaStatus('APPROVED')).toBe('APPROVED'));
  it('PENDING → PENDING', () => expect(mapMetaStatus('PENDING')).toBe('PENDING'));
  it('PENDING_DELETION → DISABLED', () => expect(mapMetaStatus('PENDING_DELETION')).toBe('DISABLED'));
  it('desconhecido → PENDING (fallback)', () => expect(mapMetaStatus('NEW_STATUS')).toBe('PENDING'));
});
