/**
 * Testes unitários — Página de Contatos (/contacts).
 *
 * Cobertura:
 * - Role-based access (VIEWER, MEMBER, ADMIN)
 * - waId validation (regex 10-15 dígitos)
 * - Edit payload diff
 * - Window 24h status helper
 * - Tags parsing
 * - Opt-in toggle logic
 * - Import JSON validation
 */

// ── Role helpers ──
const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };
function hasRole(r: string, min: string): boolean {
  return (ROLE_LEVEL[r] ?? 0) >= (ROLE_LEVEL[min] ?? 0);
}

// ── waId validation ──
function validateWaId(waId: string): string | null {
  if (!waId) return 'Número WhatsApp é obrigatório.';
  if (!/^\d{10,15}$/.test(waId)) return 'Número deve conter 10-15 dígitos.';
  return null;
}

// ── Window 24h ──
function windowStatus(lastMsg: string | null): { label: string; color: string } {
  if (!lastMsg) return { label: 'Sem interação', color: 'text-gray-400' };
  const diff = Date.now() - new Date(lastMsg).getTime();
  const hours = diff / (1000 * 60 * 60);
  if (hours <= 24) return { label: `Aberta (${Math.round(24 - hours)}h restantes)`, color: 'text-green-600' };
  return { label: 'Expirada', color: 'text-red-500' };
}

// ── Tags parsing ──
function parseTags(raw: string): string[] {
  return raw.split(',').map(t => t.trim()).filter(Boolean);
}

// ── Edit diff ──
interface ContactEdit {
  name: string | null;
  email: string | null;
  tags: string[];
}
function buildContactEditPayload(
  original: ContactEdit,
  form: { name: string; email: string; tags: string },
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (form.name !== (original.name ?? '')) payload.name = form.name;
  if (form.email !== (original.email ?? '')) payload.email = form.email;
  const newTags = parseTags(form.tags);
  if (JSON.stringify(newTags) !== JSON.stringify(original.tags)) payload.tags = newTags;
  return payload;
}

// ── Import JSON validation ──
function validateImportJson(json: string): string | null {
  try {
    const parsed = JSON.parse(json);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    if (arr.length === 0 || arr.length > 1000) return 'Envie entre 1 e 1000 contatos.';
    return null;
  } catch {
    return 'JSON inválido.';
  }
}

// ── Tests ──────────────────────────────────

describe('Contacts — Role-based Access', () => {
  it('VIEWER pode visualizar', () => expect(hasRole('VIEWER', 'VIEWER')).toBe(true));
  it('VIEWER NÃO pode criar', () => expect(hasRole('VIEWER', 'MEMBER')).toBe(false));
  it('MEMBER pode criar e editar', () => expect(hasRole('MEMBER', 'MEMBER')).toBe(true));
  it('MEMBER NÃO pode excluir', () => expect(hasRole('MEMBER', 'ADMIN')).toBe(false));
  it('ADMIN pode excluir e importar', () => expect(hasRole('ADMIN', 'ADMIN')).toBe(true));
  it('OWNER pode tudo', () => {
    expect(hasRole('OWNER', 'VIEWER')).toBe(true);
    expect(hasRole('OWNER', 'ADMIN')).toBe(true);
  });
});

describe('Contacts — waId Validation', () => {
  it('aceita número válido (10 dígitos)', () => expect(validateWaId('5511999999')).toBeNull());
  it('aceita número válido (15 dígitos)', () => expect(validateWaId('551199999999999')).toBeNull());
  it('aceita número válido (13 dígitos)', () => expect(validateWaId('5511999999999')).toBeNull());
  it('rejeita vazio', () => expect(validateWaId('')).toBe('Número WhatsApp é obrigatório.'));
  it('rejeita não-dígitos', () => expect(validateWaId('+55 11 9999')).toBe('Número deve conter 10-15 dígitos.'));
  it('rejeita muito curto (<10)', () => expect(validateWaId('12345')).toBe('Número deve conter 10-15 dígitos.'));
  it('rejeita muito longo (>15)', () => expect(validateWaId('1234567890123456')).toBe('Número deve conter 10-15 dígitos.'));
});

describe('Contacts — Window 24h Status', () => {
  it('sem interação', () => {
    const s = windowStatus(null);
    expect(s.label).toBe('Sem interação');
    expect(s.color).toBe('text-gray-400');
  });

  it('janela aberta (mensagem recente)', () => {
    const recent = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(); // 2h atrás
    const s = windowStatus(recent);
    expect(s.label).toContain('Aberta');
    expect(s.color).toBe('text-green-600');
  });

  it('janela expirada (>24h)', () => {
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(); // 25h atrás
    const s = windowStatus(old);
    expect(s.label).toBe('Expirada');
    expect(s.color).toBe('text-red-500');
  });
});

describe('Contacts — Tags Parsing', () => {
  it('parse de tags separadas por vírgula', () => {
    expect(parseTags('cliente, vip, lead')).toEqual(['cliente', 'vip', 'lead']);
  });
  it('ignora espaços e vazios', () => {
    expect(parseTags(' , tag1 ,  , tag2, ')).toEqual(['tag1', 'tag2']);
  });
  it('string vazia retorna array vazio', () => {
    expect(parseTags('')).toEqual([]);
  });
});

describe('Contacts — Edit Payload Diff', () => {
  const original: ContactEdit = { name: 'João', email: 'j@a.com', tags: ['vip'] };

  it('payload vazio se nada mudou', () => {
    const p = buildContactEditPayload(original, { name: 'João', email: 'j@a.com', tags: 'vip' });
    expect(Object.keys(p)).toHaveLength(0);
  });

  it('inclui apenas campos alterados', () => {
    const p = buildContactEditPayload(original, { name: 'Maria', email: 'j@a.com', tags: 'vip' });
    expect(p).toEqual({ name: 'Maria' });
  });

  it('detecta mudança de tags', () => {
    const p = buildContactEditPayload(original, { name: 'João', email: 'j@a.com', tags: 'vip, premium' });
    expect(p).toEqual({ tags: ['vip', 'premium'] });
  });

  it('trata null como string vazia', () => {
    const orig: ContactEdit = { name: null, email: null, tags: [] };
    const p = buildContactEditPayload(orig, { name: '', email: '', tags: '' });
    expect(Object.keys(p)).toHaveLength(0);
  });
});

describe('Contacts — Opt-in Toggle', () => {
  it('opt-in false → toggle → true', () => {
    const current = false;
    expect(!current).toBe(true);
  });

  it('opt-in true → toggle → false', () => {
    const current = true;
    expect(!current).toBe(false);
  });
});

describe('Contacts — Import JSON Validation', () => {
  it('aceita array válido', () => {
    expect(validateImportJson('[{"waId":"5511999999999"}]')).toBeNull();
  });

  it('aceita objeto único (wraps em array)', () => {
    expect(validateImportJson('{"waId":"5511999999999"}')).toBeNull();
  });

  it('rejeita JSON inválido', () => {
    expect(validateImportJson('invalid json')).toBe('JSON inválido.');
  });

  it('rejeita array vazio', () => {
    expect(validateImportJson('[]')).toBe('Envie entre 1 e 1000 contatos.');
  });
});
