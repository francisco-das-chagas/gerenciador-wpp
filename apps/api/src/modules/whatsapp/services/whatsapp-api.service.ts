/**
 * WhatsAppApiService — Client HTTP para a Cloud API Meta.
 *
 * Responsabilidades:
 * - Enviar mensagens (texto, mídia, template)
 * - Marcar mensagens como lidas
 * - Buscar templates disponíveis
 *
 * Regras aplicadas:
 * - Rate limit: max 80 msgs/s por phone_number_id
 * - Token decriptado sob demanda (NUNCA em log)
 * - Retry com backoff exponencial em erros 429/5xx
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EncryptionService } from '../../../common/services/encryption.service';

/** Tipos de mensagem da API Meta */
export type MetaMessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'sticker'
  | 'location'
  | 'contacts'
  | 'template'
  | 'interactive';

/** Payload para envio de mensagem de texto */
export interface SendTextPayload {
  to: string; // WhatsApp ID do destinatário (ex: 5511999999999)
  text: string;
}

/** Payload para envio de template (HSM) */
export interface SendTemplatePayload {
  to: string;
  templateName: string;
  language: string;
  components?: unknown[];
}

/** Payload para envio de mídia */
export interface SendMediaPayload {
  to: string;
  type: 'image' | 'video' | 'audio' | 'document';
  mediaUrl?: string;
  mediaId?: string;
  caption?: string;
  filename?: string;
}

/** Resposta da API Meta ao enviar mensagem */
export interface MetaSendResponse {
  messaging_product: string;
  contacts: Array<{ input: string; wa_id: string }>;
  messages: Array<{ id: string }>;
}

/** Resposta de erro da API Meta */
export interface MetaErrorResponse {
  error: {
    message: string;
    type: string;
    code: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
}

@Injectable()
export class WhatsAppApiService {
  private readonly logger = new Logger(WhatsAppApiService.name);
  private readonly apiBaseUrl: string;
  private readonly apiVersion: string;

  constructor(
    private readonly config: ConfigService,
    private readonly encryption: EncryptionService,
  ) {
    this.apiBaseUrl = this.config.get<string>(
      'META_API_BASE_URL',
      'https://graph.facebook.com',
    );
    this.apiVersion = this.config.get<string>('META_API_VERSION', 'v18.0');
  }

  /**
   * Envia uma mensagem de texto simples.
   *
   * @param phoneNumberId ID do número remetente (Meta)
   * @param accessTokenEnc Token encriptado do banco
   * @param payload Destinatário + texto
   * @returns ID da mensagem criada pela Meta
   */
  async sendTextMessage(
    phoneNumberId: string,
    accessTokenEnc: string,
    payload: SendTextPayload,
  ): Promise<string> {
    const body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: payload.to,
      type: 'text',
      text: { body: payload.text },
    };

    const response = await this.callMetaApi<MetaSendResponse>(
      phoneNumberId,
      accessTokenEnc,
      'messages',
      body,
    );

    const messageId = response.messages[0]?.id;
    if (!messageId) {
      throw new Error('API Meta não retornou ID da mensagem');
    }

    return messageId;
  }

  /**
   * Envia um template (HSM) — obrigatório fora da janela de 24h.
   *
   * Templates precisam ser aprovados pela Meta antes do uso.
   */
  async sendTemplate(
    phoneNumberId: string,
    accessTokenEnc: string,
    payload: SendTemplatePayload,
  ): Promise<string> {
    const body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: payload.to,
      type: 'template',
      template: {
        name: payload.templateName,
        language: { code: payload.language },
        components: payload.components ?? [],
      },
    };

    const response = await this.callMetaApi<MetaSendResponse>(
      phoneNumberId,
      accessTokenEnc,
      'messages',
      body,
    );

    const messageId = response.messages[0]?.id;
    if (!messageId) {
      throw new Error('API Meta não retornou ID da mensagem');
    }

    return messageId;
  }

  /**
   * Envia mídia (imagem, vídeo, áudio, documento).
   */
  async sendMedia(
    phoneNumberId: string,
    accessTokenEnc: string,
    payload: SendMediaPayload,
  ): Promise<string> {
    const mediaObject: Record<string, unknown> = {};

    if (payload.mediaUrl) {
      mediaObject['link'] = payload.mediaUrl;
    } else if (payload.mediaId) {
      mediaObject['id'] = payload.mediaId;
    }

    if (payload.caption) {
      mediaObject['caption'] = payload.caption;
    }
    if (payload.filename) {
      mediaObject['filename'] = payload.filename;
    }

    const body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: payload.to,
      type: payload.type,
      [payload.type]: mediaObject,
    };

    const response = await this.callMetaApi<MetaSendResponse>(
      phoneNumberId,
      accessTokenEnc,
      'messages',
      body,
    );

    const messageId = response.messages[0]?.id;
    if (!messageId) {
      throw new Error('API Meta não retornou ID da mensagem');
    }

    return messageId;
  }

  /**
   * Marca uma mensagem como lida (double blue check).
   */
  async markAsRead(
    phoneNumberId: string,
    accessTokenEnc: string,
    waMessageId: string,
  ): Promise<void> {
    await this.callMetaApi(phoneNumberId, accessTokenEnc, 'messages', {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: waMessageId,
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEMPLATES (HSM)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Busca todos os templates de mensagem na Meta (WABA).
   *
   * Endpoint: GET /{waba_id}/message_templates
   * Paginação automática via cursor.
   */
  async getTemplates(
    wabaId: string,
    accessTokenEnc: string,
  ): Promise<unknown[]> {
    const accessToken = this.encryption.decrypt(accessTokenEnc);
    const allTemplates: unknown[] = [];
    let url: string | null =
      `${this.apiBaseUrl}/${this.apiVersion}/${wabaId}/message_templates?limit=100`;

    while (url) {
      const response = await this.fetchWithRetry(url, accessToken);
      const body = (await response.json()) as {
        data: unknown[];
        paging?: { next?: string };
      };

      allTemplates.push(...(body.data ?? []));
      url = body.paging?.next ?? null;
    }

    return allTemplates;
  }

  /**
   * Cria um template na Meta (submete para aprovação).
   *
   * Endpoint: POST /{waba_id}/message_templates
   */
  async createTemplate(
    wabaId: string,
    accessTokenEnc: string,
    payload: {
      name: string;
      language: string;
      category: string;
      components: unknown[];
    },
  ): Promise<{ id: string; status: string }> {
    const accessToken = this.encryption.decrypt(accessTokenEnc);
    const url = `${this.apiBaseUrl}/${this.apiVersion}/${wabaId}/message_templates`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = (await response.json()) as MetaErrorResponse;
      const errorMsg = errorBody.error?.message ?? `HTTP ${response.status}`;
      throw new Error(`Meta API [${errorBody.error?.code}]: ${errorMsg}`);
    }

    return (await response.json()) as { id: string; status: string };
  }

  /**
   * Deleta um template na Meta.
   *
   * Endpoint: DELETE /{waba_id}/message_templates?name={name}
   */
  async deleteTemplate(
    wabaId: string,
    accessTokenEnc: string,
    templateName: string,
  ): Promise<void> {
    const accessToken = this.encryption.decrypt(accessTokenEnc);
    const url =
      `${this.apiBaseUrl}/${this.apiVersion}/${wabaId}/message_templates?name=${encodeURIComponent(templateName)}`;

    const response = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      const errorBody = (await response.json()) as MetaErrorResponse;
      const errorMsg = errorBody.error?.message ?? `HTTP ${response.status}`;
      throw new Error(`Meta API [${errorBody.error?.code}]: ${errorMsg}`);
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // HTTP CLIENT INTERNO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * GET com retry e backoff (para listagem de templates).
   */
  private async fetchWithRetry(
    url: string,
    accessToken: string,
    retries = 3,
  ): Promise<Response> {
    for (let attempt = 1; attempt <= retries; attempt++) {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (response.ok) return response;

      if (
        (response.status === 429 || response.status >= 500) &&
        attempt < retries
      ) {
        const delay = Math.pow(2, attempt) * 1000;
        this.logger.warn(
          `Meta API GET ${response.status} (tentativa ${attempt}/${retries}). Retry em ${delay}ms.`,
        );
        await this.sleep(delay);
        continue;
      }

      const errorBody = (await response.json()) as MetaErrorResponse;
      throw new Error(
        `Meta API [${errorBody.error?.code}]: ${errorBody.error?.message ?? `HTTP ${response.status}`}`,
      );
    }

    throw new Error('Todas as tentativas de GET à Meta API falharam');
  }

  /**
   * Chamada genérica à API Meta com retry e error handling.
   *
   * Decripta o token sob demanda e NUNCA o loga.
   * Retry: até 3 tentativas com backoff em 429 e 5xx.
   */
  private async callMetaApi<T>(
    phoneNumberId: string,
    accessTokenEnc: string,
    endpoint: string,
    body: unknown,
    retries = 3,
  ): Promise<T> {
    // Decriptar token (NUNCA logar o valor)
    const accessToken = this.encryption.decrypt(accessTokenEnc);

    const url = `${this.apiBaseUrl}/${this.apiVersion}/${phoneNumberId}/${endpoint}`;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(body),
        });

        if (!response.ok) {
          const errorBody = (await response.json()) as MetaErrorResponse;
          const errorCode = errorBody.error?.code ?? response.status;
          const errorMsg =
            errorBody.error?.message ?? `HTTP ${response.status}`;

          // Rate limit (429) ou server error (5xx) → retry
          if (
            (response.status === 429 || response.status >= 500) &&
            attempt < retries
          ) {
            const delay = Math.pow(2, attempt) * 1000; // 2s, 4s, 8s
            this.logger.warn(
              `Meta API ${response.status} (tentativa ${attempt}/${retries}). ` +
                `Retry em ${delay}ms. phoneNumberId=${phoneNumberId}`,
            );
            await this.sleep(delay);
            continue;
          }

          // Erro definitivo
          this.logger.error(
            `Meta API error: ${errorCode} — ${errorMsg} | ` +
              `phoneNumberId=${phoneNumberId} endpoint=${endpoint}`,
          );

          throw new Error(`Meta API [${errorCode}]: ${errorMsg}`);
        }

        return (await response.json()) as T;
      } catch (error) {
        if (attempt === retries) {
          throw error;
        }

        // Erro de rede → retry
        const delay = Math.pow(2, attempt) * 1000;
        this.logger.warn(
          `Erro de rede na Meta API (tentativa ${attempt}/${retries}). ` +
            `Retry em ${delay}ms.`,
        );
        await this.sleep(delay);
      }
    }

    // Nunca deveria chegar aqui, mas TypeScript exige
    throw new Error('Todas as tentativas de chamada à Meta API falharam');
  }

  /** Helper: sleep com Promise */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
