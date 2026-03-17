/**
 * IWhatsAppProvider — Interface comum para providers WhatsApp.
 *
 * Implementações:
 * - MetaProvider  → Cloud API oficial (graph.facebook.com)
 * - ZApiProvider  → Z-API (api.z-api.io)
 *
 * Cada provider traduz as chamadas genéricas para o formato
 * específico da sua API, mantendo o contrato uniforme.
 */

/** Resultado genérico de envio de mensagem */
export interface SendResult {
  /** ID da mensagem retornado pelo provider */
  providerMessageId: string;
}

/** Payload genérico para envio de texto */
export interface ProviderSendTextPayload {
  to: string;
  text: string;
}

/** Payload genérico para envio de template (HSM) */
export interface ProviderSendTemplatePayload {
  to: string;
  templateName: string;
  language: string;
  components?: unknown[];
}

/** Payload genérico para envio de mídia */
export interface ProviderSendMediaPayload {
  to: string;
  type: 'image' | 'video' | 'audio' | 'document';
  mediaUrl?: string;
  mediaId?: string;
  caption?: string;
  filename?: string;
}

/** Credenciais decodificadas do provider */
export interface ProviderCredentials {
  /** Para Meta: phoneNumberId | Para Z-API: instanceId */
  identifier: string;
  /** Token decriptado (accessToken ou Z-API token) */
  token: string;
  /** Meta-only: WABA ID */
  wabaId?: string;
  /** Z-API-only: Client Token (segurança webhook) */
  clientToken?: string;
}

/** Status da instância (relevante para Z-API) */
export interface InstanceStatus {
  connected: boolean;
  /** 'open' | 'close' | 'connecting' para Z-API; 'connected' para Meta */
  state: string;
  /** QR Code base64 (Z-API only, quando state='open' e não conectado) */
  qrCode?: string;
}

/**
 * Contrato que todo provider WhatsApp deve implementar.
 */
export interface IWhatsAppProvider {
  /** Identificador do provider (ex: 'META', 'ZAPI') */
  readonly providerName: string;

  /** Envia mensagem de texto simples */
  sendText(
    credentials: ProviderCredentials,
    payload: ProviderSendTextPayload,
  ): Promise<SendResult>;

  /** Envia template HSM (Meta) ou mensagem com botões (Z-API fallback) */
  sendTemplate(
    credentials: ProviderCredentials,
    payload: ProviderSendTemplatePayload,
  ): Promise<SendResult>;

  /** Envia mídia (imagem, vídeo, áudio, documento) */
  sendMedia(
    credentials: ProviderCredentials,
    payload: ProviderSendMediaPayload,
  ): Promise<SendResult>;

  /** Marca mensagem como lida (double blue check) */
  markAsRead(
    credentials: ProviderCredentials,
    providerMessageId: string,
  ): Promise<void>;

  /** Verifica status da conexão/instância */
  getInstanceStatus(
    credentials: ProviderCredentials,
  ): Promise<InstanceStatus>;

  /**
   * Indica se este provider aplica a regra de janela 24h.
   * Meta: true (obrigatório pela política oficial)
   * Z-API: false (API não-oficial, sem enforcement)
   */
  readonly enforces24hWindow: boolean;

  /**
   * Indica se este provider exige opt-in explícito do contato.
   * Meta: true (obrigatório pela política oficial + LGPD)
   * Z-API: false (API não-oficial, sem enforcement)
   */
  readonly requiresOptIn: boolean;

  /**
   * Indica se este provider suporta templates HSM nativamente.
   * Meta: true
   * Z-API: false
   */
  readonly supportsTemplates: boolean;
}
