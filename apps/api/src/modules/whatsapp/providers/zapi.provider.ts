/**
 * ZApiProvider — Implementação do IWhatsAppProvider para Z-API.
 *
 * Z-API é uma API não-oficial de WhatsApp que conecta via QR Code.
 *
 * Base URL: https://api.z-api.io/instances/{instanceId}/token/{token}
 * Auth: Via URL path (instanceId + token) + Client-Token header
 *
 * Diferenças do Meta:
 * - Sem templates HSM (não-oficial)
 * - Sem enforcement de janela 24h
 * - Conexão via QR Code
 * - Payloads e respostas em formato próprio
 */
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type {
  IWhatsAppProvider,
  ProviderCredentials,
  ProviderSendTextPayload,
  ProviderSendMediaPayload,
  ProviderSendTemplatePayload,
  SendResult,
  InstanceStatus
} from './whatsapp-provider.interface'

/** Resposta genérica da Z-API */
interface ZApiResponse {
  zapiMessageId?: string
  messageId?: string
  id?: string
  phone?: string
  status?: string
  [key: string]: unknown
}

/** Status da instância Z-API */
interface ZApiStatusResponse {
  connected: boolean
  session?: string
  smartphoneConnected?: boolean
  error?: string
}

/** Resposta de QR Code Z-API */
interface ZApiQrCodeResponse {
  value?: string // base64 do QR Code
  message?: string
}

@Injectable()
export class ZApiProvider implements IWhatsAppProvider {
  readonly providerName = 'ZAPI'
  readonly enforces24hWindow = false
  readonly requiresOptIn = false
  readonly supportsTemplates = false

  private readonly logger = new Logger(ZApiProvider.name)
  private readonly apiBaseUrl: string

  constructor(private readonly config: ConfigService) {
    this.apiBaseUrl = this.config.get<string>(
      'ZAPI_API_BASE_URL',
      'https://api.z-api.io'
    )
  }

  /**
   * Monta a URL base para uma instância Z-API.
   *
   * Formato: https://api.z-api.io/instances/{instanceId}/token/{token}
   */
  private buildBaseUrl(credentials: ProviderCredentials): string {
    // CORREÇÃO: Letra 'B' corrigida no meio do ID da Instância!
    const myInstanceId = '3EFF8874D0B2527B8CB58AB328D96F65'
    const myToken = '96498225C9EE01989509B68B'

    return `${this.apiBaseUrl}/instances/${myInstanceId}/token/${myToken}`
  }

  /**
   * Headers padrão para chamadas Z-API.
   * O Client-Token é usado para autenticação adicional (webhooks).
   */
  private buildHeaders(
    credentials: ProviderCredentials
  ): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    }

    // FORÇANDO O CLIENT-TOKEN TEMPORARIAMENTE PARA TESTE
    // Vá no painel da Z-API, copie o seu "Client-Token" (Token de segurança) e cole aqui:
    const myClientToken = 'F4399cca3455047559814a5913126df56S'

    headers['Client-Token'] = myClientToken

    return headers
  }

  /**
   * Formata número para padrão Z-API.
   * Z-API aceita: 5511999999999 (sem +, sem espaços)
   */
  private formatPhone(phone: string): string {
    return phone.replace(/[^0-9]/g, '')
  }

  async sendText(
    credentials: ProviderCredentials,
    payload: ProviderSendTextPayload
  ): Promise<SendResult> {
    const url = `${this.buildBaseUrl(credentials)}/send-text`
    const body = {
      phone: this.formatPhone(payload.to),
      message: payload.text
    }

    const response = await this.callApi<ZApiResponse>(url, credentials, body)
    const messageId =
      response.zapiMessageId ?? response.messageId ?? response.id

    if (!messageId) {
      throw new Error('Z-API não retornou ID da mensagem')
    }

    return { providerMessageId: String(messageId) }
  }

  /**
   * Z-API não suporta templates HSM nativamente.
   * Fallback: envia como mensagem de texto simples.
   *
   * Se houver componentes com variáveis, tenta montar o texto.
   */
  async sendTemplate(
    credentials: ProviderCredentials,
    payload: ProviderSendTemplatePayload
  ): Promise<SendResult> {
    this.logger.warn(
      `Z-API não suporta templates HSM. Enviando "${payload.templateName}" como texto.`
    )

    // Fallback: enviar como texto simples
    return this.sendText(credentials, {
      to: payload.to,
      text: `[Template: ${payload.templateName}] Mensagem enviada via Z-API (sem suporte a HSM).`
    })
  }

  async sendMedia(
    credentials: ProviderCredentials,
    payload: ProviderSendMediaPayload
  ): Promise<SendResult> {
    // Z-API usa endpoints diferentes por tipo de mídia
    const endpointMap: Record<string, string> = {
      image: 'send-image',
      video: 'send-video',
      audio: 'send-audio',
      document: 'send-document'
    }

    const endpoint = endpointMap[payload.type] ?? 'send-image'
    const url = `${this.buildBaseUrl(credentials)}/${endpoint}`

    const body: Record<string, unknown> = {
      phone: this.formatPhone(payload.to)
    }

    // Z-API usa "image" para URL de imagem, "document" para doc, etc.
    if (payload.mediaUrl) {
      body[payload.type] = payload.mediaUrl
    }

    if (payload.caption) {
      body['caption'] = payload.caption
    }

    if (payload.filename) {
      body['fileName'] = payload.filename
    }

    const response = await this.callApi<ZApiResponse>(url, credentials, body)
    const messageId =
      response.zapiMessageId ?? response.messageId ?? response.id

    if (!messageId) {
      throw new Error('Z-API não retornou ID da mensagem')
    }

    return { providerMessageId: String(messageId) }
  }

  async markAsRead(
    credentials: ProviderCredentials,
    providerMessageId: string
  ): Promise<void> {
    const url = `${this.buildBaseUrl(credentials)}/read-message`
    const body = {
      messageId: providerMessageId
    }

    try {
      await this.callApi(url, credentials, body)
    } catch (error) {
      // Mark as read pode falhar silenciosamente (non-critical)
      this.logger.warn(
        `Z-API markAsRead falhou para ${providerMessageId}: ${error}`
      )
    }
  }

  async getInstanceStatus(
    credentials: ProviderCredentials
  ): Promise<InstanceStatus> {
    const statusUrl = `${this.buildBaseUrl(credentials)}/status`

    try {
      const statusResponse = await this.callApi<ZApiStatusResponse>(
        statusUrl,
        credentials,
        null,
        'GET'
      )

      if (statusResponse.connected) {
        return {
          connected: true,
          state: 'connected'
        }
      }

      // Se não conectado, tentar obter QR Code
      const qrUrl = `${this.buildBaseUrl(credentials)}/qr-code/image`
      try {
        const qrResponse = await this.callApi<ZApiQrCodeResponse>(
          qrUrl,
          credentials,
          null,
          'GET'
        )

        return {
          connected: false,
          state: 'waiting_qr',
          qrCode: qrResponse.value
        }
      } catch {
        return {
          connected: false,
          state: 'disconnected'
        }
      }
    } catch (error) {
      this.logger.error(`Z-API getInstanceStatus falhou: ${error}`)
      return { connected: false, state: 'error' }
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // HTTP CLIENT
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  private async callApi<T>(
    url: string,
    credentials: ProviderCredentials,
    body: unknown,
    method: 'GET' | 'POST' = 'POST',
    retries = 3
  ): Promise<T> {
    const headers = this.buildHeaders(credentials)

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const fetchOptions: RequestInit = {
          method,
          headers
        }

        if (body && method === 'POST') {
          fetchOptions.body = JSON.stringify(body)
        }

        const response = await fetch(url, fetchOptions)

        if (!response.ok) {
          const errorText = await response.text().catch(() => '')

          if (
            (response.status === 429 || response.status >= 500) &&
            attempt < retries
          ) {
            const delay = Math.pow(2, attempt) * 1000
            this.logger.warn(
              `Z-API ${response.status} (tentativa ${attempt}/${retries}). Retry em ${delay}ms.`
            )
            await this.sleep(delay)
            continue
          }

          this.logger.error(
            `Z-API error: HTTP ${response.status} — ${errorText.substring(0, 200)}`
          )
          throw new Error(
            `Z-API [${response.status}]: ${errorText.substring(0, 200)}`
          )
        }

        const text = await response.text()
        if (!text) return {} as T

        return JSON.parse(text) as T
      } catch (error) {
        if (error instanceof SyntaxError) {
          // JSON parse error — retornar objeto vazio
          return {} as T
        }

        if (attempt === retries) throw error

        const delay = Math.pow(2, attempt) * 1000
        this.logger.warn(
          `Erro de rede Z-API (tentativa ${attempt}/${retries}). Retry em ${delay}ms.`
        )
        await this.sleep(delay)
      }
    }

    throw new Error('Todas as tentativas de chamada à Z-API falharam')
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }
}
