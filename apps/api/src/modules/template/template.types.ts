/**
 * Tipos e interfaces do Template Manager.
 *
 * Compatível com a Cloud API Meta v18+.
 * Referência: https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates
 */

// ──────────────────────────────────
// Enums locais (espelham Prisma)
// ──────────────────────────────────

export type TemplateCategoryType = 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';

export type TemplateStatusType =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'PAUSED'
  | 'DISABLED'
  | 'IN_APPEAL';

export type TemplateQualityScore = 'GREEN' | 'YELLOW' | 'RED' | 'UNKNOWN';

// ──────────────────────────────────
// Componentes do Template (Meta API)
// ──────────────────────────────────

export type TemplateComponentType = 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
export type TemplateHeaderFormat = 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
export type TemplateButtonType = 'PHONE_NUMBER' | 'URL' | 'QUICK_REPLY';

export interface TemplateComponent {
  type: TemplateComponentType;
  format?: TemplateHeaderFormat;
  text?: string;
  example?: {
    header_text?: string[];
    body_text?: string[][];
    header_handle?: string[];
  };
  buttons?: TemplateButton[];
}

export interface TemplateButton {
  type: TemplateButtonType;
  text: string;
  phone_number?: string;
  url?: string;
  example?: string[];
}

// ──────────────────────────────────
// Resposta da Meta API (GET templates)
// ──────────────────────────────────

export interface MetaTemplateResponse {
  data: MetaTemplate[];
  paging?: {
    cursors?: { before: string; after: string };
    next?: string;
  };
}

export interface MetaTemplate {
  id: string;
  name: string;
  language: string;
  category: TemplateCategoryType;
  status: string; // Meta retorna em UPPER_CASE
  components: TemplateComponent[];
  quality_score?: { score: TemplateQualityScore };
  rejected_reason?: string;
}

// ──────────────────────────────────
// Input para criação local
// ──────────────────────────────────

export interface CreateTemplateInput {
  name: string;
  language: string;
  category: TemplateCategoryType;
  components: TemplateComponent[];
  whatsappAccountId: string;
}

// ──────────────────────────────────
// Filtros de consulta
// ──────────────────────────────────

export interface TemplateFilters {
  status?: TemplateStatusType;
  category?: TemplateCategoryType;
  name?: string;
  whatsappAccountId?: string;
}

// ──────────────────────────────────
// Resultado de sincronização
// ──────────────────────────────────

export interface TemplateSyncResult {
  whatsappAccountId: string;
  total: number;
  created: number;
  updated: number;
  removed: number;
  errors: string[];
}
