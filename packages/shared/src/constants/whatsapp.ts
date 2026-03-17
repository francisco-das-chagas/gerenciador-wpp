/**
 * Constantes relacionadas ao WhatsApp Cloud API.
 */

/** Janela de 24h para mensagens (em milissegundos) */
export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000; // 86.400.000 ms

/** Rate limit da Meta: máximo de mensagens por segundo por phone_number_id */
export const META_RATE_LIMIT_PER_SECOND = 80;

/** Versão da API Meta utilizada */
export const META_API_VERSION = 'v18.0';

/** URL base da API Meta */
export const META_API_BASE_URL = 'https://graph.facebook.com';

/** Tipos de mensagem suportados pela API Meta */
export const SUPPORTED_MSG_TYPES = [
  'text',
  'image',
  'video',
  'audio',
  'document',
  'sticker',
  'location',
  'contacts',
  'template',
  'interactive',
] as const;

/** Status de webhook do WhatsApp */
export const WEBHOOK_STATUSES = [
  'sent',
  'delivered',
  'read',
  'failed',
] as const;
