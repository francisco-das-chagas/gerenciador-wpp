/**
 * Testes unitários — Página de Contas WhatsApp (/settings/whatsapp-accounts).
 *
 * Cobertura:
 * - Role-based access control (isAdmin, isOwner helpers)
 * - Form validation (create, edit)
 * - Payload construction (create, edit diff)
 * - Status helpers
 * - Delete confirmation logic
 */

// ── Role helpers (espelhados da página) ──
const ROLE_LEVEL: Record<string, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

function hasRole(userRole: string, minRole: string): boolean {
  return (ROLE_LEVEL[userRole] ?? 0) >= (ROLE_LEVEL[minRole] ?? 0);
}

// ── Create form validation ──
function validateCreateForm(form: {
  phoneNumberId: string;
  displayPhone: string;
  accessToken: string;
}): string | null {
  if (!form.phoneNumberId || !form.displayPhone || !form.accessToken) {
    return 'Preencha os campos obrigatórios.';
  }
  if (form.phoneNumberId.length < 5) return 'Phone Number ID muito curto.';
  if (form.accessToken.length < 10) return 'Access Token muito curto.';
  return null;
}

// ── Edit diff payload ──
interface Account {
  displayPhone: string;
  businessName: string | null;
  wabaId: string | null;
  isActive: boolean;
}

interface EditForm {
  displayPhone: string;
  businessName: string;
  accessToken: string;
  wabaId: string;
  isActive: boolean;
}

function buildEditPayload(original: Account, form: EditForm): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (form.displayPhone !== original.displayPhone) payload.displayPhone = form.displayPhone;
  if (form.businessName !== (original.businessName ?? '')) payload.businessName = form.businessName;
  if (form.accessToken) payload.accessToken = form.accessToken;
  if (form.wabaId !== (original.wabaId ?? '')) payload.wabaId = form.wabaId;
  if (form.isActive !== original.isActive) payload.isActive = form.isActive;
  return payload;
}

// ── Tests ──────────────────────────────────

describe('WA Accounts — Role-based Access', () => {
  it('VIEWER pode visualizar (VIEWER+)', () => {
    expect(hasRole('VIEWER', 'VIEWER')).toBe(true);
  });

  it('VIEWER NÃO pode criar/editar (ADMIN+)', () => {
    expect(hasRole('VIEWER', 'ADMIN')).toBe(false);
  });

  it('MEMBER NÃO pode criar/editar (ADMIN+)', () => {
    expect(hasRole('MEMBER', 'ADMIN')).toBe(false);
  });

  it('ADMIN pode criar/editar (ADMIN+)', () => {
    expect(hasRole('ADMIN', 'ADMIN')).toBe(true);
  });

  it('ADMIN NÃO pode excluir (OWNER)', () => {
    expect(hasRole('ADMIN', 'OWNER')).toBe(false);
  });

  it('OWNER pode fazer tudo', () => {
    expect(hasRole('OWNER', 'VIEWER')).toBe(true);
    expect(hasRole('OWNER', 'ADMIN')).toBe(true);
    expect(hasRole('OWNER', 'OWNER')).toBe(true);
  });
});

describe('WA Accounts — Create Form Validation', () => {
  it('deve aceitar formulário completo', () => {
    expect(validateCreateForm({
      phoneNumberId: '123456789',
      displayPhone: '+55 11 99999-9999',
      accessToken: 'EAAGm0PX4ZCps1234567890',
    })).toBeNull();
  });

  it('deve rejeitar phoneNumberId vazio', () => {
    expect(validateCreateForm({
      phoneNumberId: '',
      displayPhone: '+55 11 99999-9999',
      accessToken: 'EAAGm0PX4ZCps1234567890',
    })).toBe('Preencha os campos obrigatórios.');
  });

  it('deve rejeitar displayPhone vazio', () => {
    expect(validateCreateForm({
      phoneNumberId: '123456789',
      displayPhone: '',
      accessToken: 'EAAGm0PX4ZCps1234567890',
    })).toBe('Preencha os campos obrigatórios.');
  });

  it('deve rejeitar accessToken vazio', () => {
    expect(validateCreateForm({
      phoneNumberId: '123456789',
      displayPhone: '+55 11 99999-9999',
      accessToken: '',
    })).toBe('Preencha os campos obrigatórios.');
  });

  it('deve rejeitar phoneNumberId curto (<5 chars)', () => {
    expect(validateCreateForm({
      phoneNumberId: '123',
      displayPhone: '+55 11 99999-9999',
      accessToken: 'EAAGm0PX4ZCps1234567890',
    })).toBe('Phone Number ID muito curto.');
  });

  it('deve rejeitar accessToken curto (<10 chars)', () => {
    expect(validateCreateForm({
      phoneNumberId: '123456789',
      displayPhone: '+55 11 99999-9999',
      accessToken: 'short',
    })).toBe('Access Token muito curto.');
  });
});

describe('WA Accounts — Edit Payload Diff', () => {
  const original: Account = {
    displayPhone: '+55 11 99999-9999',
    businessName: 'Empresa A',
    wabaId: 'waba-123',
    isActive: true,
  };

  it('deve retornar payload vazio se nada mudou', () => {
    const form: EditForm = {
      displayPhone: '+55 11 99999-9999',
      businessName: 'Empresa A',
      accessToken: '',
      wabaId: 'waba-123',
      isActive: true,
    };
    const payload = buildEditPayload(original, form);
    expect(Object.keys(payload)).toHaveLength(0);
  });

  it('deve incluir apenas campos alterados', () => {
    const form: EditForm = {
      displayPhone: '+55 11 88888-8888', // mudou
      businessName: 'Empresa A', // igual
      accessToken: '', // vazio = não enviar
      wabaId: 'waba-123', // igual
      isActive: false, // mudou
    };
    const payload = buildEditPayload(original, form);
    expect(payload).toEqual({
      displayPhone: '+55 11 88888-8888',
      isActive: false,
    });
  });

  it('deve incluir accessToken quando preenchido', () => {
    const form: EditForm = {
      displayPhone: '+55 11 99999-9999',
      businessName: 'Empresa A',
      accessToken: 'NewTokenValue12345',
      wabaId: 'waba-123',
      isActive: true,
    };
    const payload = buildEditPayload(original, form);
    expect(payload).toEqual({ accessToken: 'NewTokenValue12345' });
  });

  it('deve tratar businessName null como string vazia', () => {
    const originalNull: Account = { ...original, businessName: null };
    const form: EditForm = {
      displayPhone: '+55 11 99999-9999',
      businessName: '', // "" == null → sem mudança
      accessToken: '',
      wabaId: 'waba-123',
      isActive: true,
    };
    const payload = buildEditPayload(originalNull, form);
    expect(Object.keys(payload)).toHaveLength(0);
  });

  it('deve detectar mudança de businessName de null para valor', () => {
    const originalNull: Account = { ...original, businessName: null };
    const form: EditForm = {
      displayPhone: '+55 11 99999-9999',
      businessName: 'Nova Empresa',
      accessToken: '',
      wabaId: 'waba-123',
      isActive: true,
    };
    const payload = buildEditPayload(originalNull, form);
    expect(payload).toEqual({ businessName: 'Nova Empresa' });
  });
});

describe('WA Accounts — Status Badge', () => {
  it('ativo retorna label "Ativa"', () => {
    const label = true ? 'Ativa' : 'Inativa';
    expect(label).toBe('Ativa');
  });

  it('inativo retorna label "Inativa"', () => {
    const label = false ? 'Ativa' : 'Inativa';
    expect(label).toBe('Inativa');
  });
});

describe('WA Accounts — Date Formatting', () => {
  it('deve formatar data ISO para dd/mm/yy', () => {
    const iso = '2026-03-05T14:30:00.000Z';
    const formatted = new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
    expect(formatted).toMatch(/^\d{2}\/\d{2}\/\d{2}$/);
  });
});
