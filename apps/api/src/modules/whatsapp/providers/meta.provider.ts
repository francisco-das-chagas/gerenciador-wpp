/**
 * MetaProvider — Implementação do IWhatsAppProvider para Cloud API Meta.
 *
 * Refatorado a partir do WhatsAppApiService original.
 * Mantém toda a lógica de envio, retry e error handling.
 *
 * Base URL: https://graph.facebook.com/v18.0
 * Auth: Bearer {accessToken}
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  IWhatsAppProvider,
  ProviderCredentials,
  ProviderSendTextPayload,
  ProviderSendMediaPayload,
  ProviderSendTemplatePayload,
  SendResult,
  InstanceStatus,
} from './whatsapp-provider.interface';

/** Resposta da API Meta ao enviar mensagem */
interface MetaSendResponse {
  messaging_product: string;
  contacts: Array<{ input: string; wa_id: string }>;
  messages: Array<{ id: string }>;
}

/** Resposta de erro da API Meta */
interface MetaErrorResponse {
  error: {
    message: string;
    type: string;
    code: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
}

@Injectable()
export class MetaProvider implements IWhatsAppProvider {
  readonly providerName = 'META';
  readonly enforces24hWindow = true;
  readonly requiresOptIn = true;
  readonly supportsTemplates = true;

  private readonly logger = new Logger(MetaProvider.name);
  private readonly apiBaseUrl: string;
  private readonly apiVersion: string;

  constructor(private readonly config: ConfigService) {
    this.apiBaseUrl = this.config.get<string>(
      'META_API_BASE_URL',
      'https://graph.facebook.com',
    );
    this.apiVersion = this.config.get<string>('META_API_VERSION', 'v18.0');
  }

  async sendText(
    credentials: ProviderCredentials,
    payload: ProviderSendTextPayload,
  ): Promise<SendResult> {
    const body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: payload.to,
      type: 'text',
      text: { body: payload.text },
    };

    const response = await this.callApi<MetaSendResponse>(
      credentials,
      'messages',
      body,
    );

    const messageId = response.messages[0]?.id;
    if (!messageId) {
      throw new Error('API Meta não retornou ID da mensagem');
    }

    return { providerMessageId: messageId };
  }

  async sendTemplate(
    credentials: ProviderCredentials,
    payload: ProviderSendTemplatePayload,
  ): Promise<SendResult> {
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

    const response = await this.callApi<MetaSendResponse>(
      credentials,
      'messages',
      body,
    );

    const messageId = response.messages[0]?.id;
    if (!messageId) {
      throw new Error('API Meta não retornou ID da mensagem');
    }

    return { providerMessageId: messageId };
  }

  async sendMedia(
    credentials: ProviderCredentials,
    payload: ProviderSendMediaPayload,
  ): Promise<SendResult> {
    const mediaObject: Record<string, unknown> = {};

    if (payload.mediaUrl) {
      mediaObject['link'] = payload.mediaUrl;
    } else if (payload.mediaId) {
      mediaObject['id'] = payload.mediaId;
    }

    if (payload.caption) mediaObject['caption'] = payload.caption;
    if (payload.filename) mediaObject['filename'] = payload.filename;

    const body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: payload.to,
      type: payload.type,
      [payload.type]: mediaObject,
    };

    const response = await this.callApi<MetaSendResponse>(
      credentials,
      'messages',
      body,
    );

    const messageId = response.messages[0]?.id;
    if (!messageId) {
      throw new Error('API Meta não retornou ID da mensagem');
    }

    return { providerMessageId: messageId };
  }

  async markAsRead(
    credentials: ProviderCredentials,
    providerMessageId: string,
  ): Promise<void> {
    await this.callApi(credentials, 'messages', {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: providerMessageId,
    });
  }

  async getInstanceStatus(
    credentials: ProviderCredentials,
  ): Promise<InstanceStatus> {
    // Meta Cloud API está sempre "conectada" se o token for válido
    // Podemos fazer uma chamada leve para verificar
    try {
      const url = `${this.apiBaseUrl}/${this.apiVersion}/${credentials.identifier}`;
      const response = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${credentials.token}` },
      });

      return {
        connected: response.ok,
        state: response.ok ? 'connected' : 'disconnected',
      };
    } catch {
      return { connected: false, state: 'error' };
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // HTTP CLIENT (retry + backoff)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  private async callApi<T>(
    credentials: ProviderCredentials,
    endpoint: string,
    body: unknown,
    retries = 3,
  ): Promise<T> {
    const url = `${this.apiBaseUrl}/${this.apiVersion}/${credentials.identifier}/${endpoint}`;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${credentials.token}`,
          },
          body: JSON.stringify(body),
        });

        if (!response.ok) {
          const errorBody = (await response.json()) as MetaErrorResponse;
          const errorCode = errorBody.error?.code ?? response.status;
          const errorMsg =
            errorBody.error?.message ?? `HTTP ${response.status}`;

          if (
            (response.status === 429 || response.status >= 500) &&
            attempt < retries
          ) {
            const delay = Math.pow(2, attempt) * 1000;
            this.logger.warn(
              `Meta API ${response.status} (tentativa ${attempt}/${retries}). Retry em ${delay}ms.`,
            );
            await this.sleep(delay);
            continue;
          }

          this.logger.error(
            `Meta API error: ${errorCode} — ${errorMsg} | identifier=${credentials.identifier}`,
          );
          throw new Error(`Meta API [${errorCode}]: ${errorMsg}`);
        }

        return (await response.json()) as T;
      } catch (error) {
        if (attempt === retries) throw error;

        const delay = Math.pow(2, attempt) * 1000;
        this.logger.warn(
          `Erro de rede Meta API (tentativa ${attempt}/${retries}). Retry em ${delay}ms.`,
        );
        await this.sleep(delay);
      }
    }

    throw new Error('Todas as tentativas de chamada à Meta API falharam');
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
