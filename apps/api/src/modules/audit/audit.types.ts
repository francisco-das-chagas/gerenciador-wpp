/**
 * Tipos e constantes do módulo de Audit Log.
 *
 * PADRÃO DE AÇÕES: {entity}.{verb}
 * Exemplos: contact.create, message.send, user.login
 *
 * LGPD Art. 37 — Registrar operações de tratamento de dados pessoais.
 * NUNCA armazena PII diretamente — usa IDs de referência.
 */

/** Entidades auditáveis */
export type AuditEntityType =
  | 'User'
  | 'Organization'
  | 'Contact'
  | 'WhatsAppAccount'
  | 'Conversation'
  | 'Message'
  | 'ScheduledMessage'
  | 'MessageTemplate'
  | 'Team';

/** Ações padrão */
export type AuditAction =
  // Auth
  | 'user.register'
  | 'user.login'
  | 'user.refresh_token'
  | 'user.update'
  | 'user.delete'
  // Organization
  | 'organization.create'
  | 'organization.update'
  | 'organization.delete'
  // WhatsApp Account
  | 'whatsapp_account.create'
  | 'whatsapp_account.update'
  | 'whatsapp_account.delete'
  | 'whatsapp_account.token_rotated'
  // Contact
  | 'contact.create'
  | 'contact.update'
  | 'contact.delete'
  | 'contact.opt_in'
  | 'contact.opt_out'
  | 'contact.import'
  // Conversation
  | 'conversation.assign'
  | 'conversation.unassign'
  | 'conversation.status_change'
  // Message
  | 'message.send'
  | 'message.schedule'
  | 'message.cancel_schedule'
  | 'message.delivered'
  | 'message.read'
  | 'message.failed'
  // Custom (extensível)
  | string;

/** Payload para criar um log de auditoria */
export interface CreateAuditLogInput {
  /** Ação executada (ex: 'contact.create') */
  action: AuditAction;
  /** Tipo da entidade afetada */
  entityType: AuditEntityType;
  /** ID da entidade afetada */
  entityId: string;
  /** ID da organização (tenant) */
  organizationId: string;
  /** ID do usuário que executou (null para ações de sistema/webhook) */
  userId?: string | null;
  /** Metadados da ação — NUNCA incluir PII */
  details?: Record<string, unknown>;
  /** IP do request (opcional) */
  ipAddress?: string;
  /** User-Agent do request (opcional) */
  userAgent?: string;
}

/** Filtros para consulta de logs */
export interface AuditLogFilters {
  action?: AuditAction;
  entityType?: AuditEntityType;
  entityId?: string;
  userId?: string;
  /** Data início (ISO 8601) */
  startDate?: string;
  /** Data fim (ISO 8601) */
  endDate?: string;
}

/** Resultado paginado de logs */
export interface AuditLogResult {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  userId: string | null;
  user?: {
    id: string;
    name: string;
    email: string;
  } | null;
}
