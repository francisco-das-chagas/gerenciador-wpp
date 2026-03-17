/**
 * Tipos relacionados a Mensagens WhatsApp.
 */

export type MsgDirection = 'INBOUND' | 'OUTBOUND';

export type MsgType =
  | 'TEXT'
  | 'IMAGE'
  | 'VIDEO'
  | 'AUDIO'
  | 'DOCUMENT'
  | 'STICKER'
  | 'LOCATION'
  | 'CONTACT'
  | 'TEMPLATE'
  | 'INTERACTIVE';

export type MsgStatus = 'PENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export type ConversationStatus = 'OPEN' | 'CLOSED' | 'PENDING' | 'ARCHIVED';

export type ScheduleStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'SENT'
  | 'FAILED'
  | 'CANCELLED';

/** Conteúdo de uma mensagem de texto */
export interface TextContent {
  text: string;
}

/** Conteúdo de uma mensagem com mídia */
export interface MediaContent {
  mediaUrl: string;
  caption?: string;
  mimeType?: string;
  fileName?: string;
}

/** Conteúdo de um template (HSM) */
export interface TemplateContent {
  templateName: string;
  language: string;
  components?: unknown[];
}
