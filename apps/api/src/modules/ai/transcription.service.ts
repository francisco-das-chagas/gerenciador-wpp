/**
 * TranscriptionService — Transcrição de áudio via Groq Whisper API.
 *
 * Usa o modelo whisper-large-v3-turbo para transcrever áudios do WhatsApp.
 * Suporta download de URLs externas e processamento de base64.
 *
 * Fluxo:
 * 1. Recebe URL do áudio (Z-API) ou base64 (gravação do atendente)
 * 2. Faz download do arquivo de áudio
 * 3. Envia para Groq Whisper API como multipart/form-data
 * 4. Retorna texto transcrito
 * 5. Atualiza o campo content.transcription da mensagem no banco
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../config/prisma.service';

@Injectable()
export class TranscriptionService {
  private readonly logger = new Logger(TranscriptionService.name);
  private readonly apiKey: string | undefined;
  private readonly whisperUrl = 'https://api.groq.com/openai/v1/audio/transcriptions';
  private readonly model = 'whisper-large-v3-turbo';

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    // Reutiliza a mesma AI_API_KEY (Groq) já configurada
    this.apiKey = config.get<string>('AI_API_KEY');

    if (this.apiKey) {
      this.logger.log('TranscriptionService configurado com Groq Whisper API');
    } else {
      this.logger.warn('AI_API_KEY não configurada — transcrição desabilitada');
    }
  }

  isConfigured(): boolean {
    return !!this.apiKey;
  }

  /**
   * Transcreve um áudio a partir de uma URL (ex: Z-API audioUrl).
   * Faz download → envia para Whisper → retorna texto.
   */
  async transcribeFromUrl(audioUrl: string): Promise<string | null> {
    if (!this.isConfigured()) {
      this.logger.warn('Transcrição ignorada: AI_API_KEY não configurada');
      return null;
    }

    try {
      // 1. Download do áudio
      this.logger.log(`Baixando áudio: ${audioUrl.substring(0, 80)}...`);
      const audioResponse = await fetch(audioUrl, { signal: AbortSignal.timeout(30000) });

      if (!audioResponse.ok) {
        this.logger.error(`Falha ao baixar áudio: ${audioResponse.status}`);
        return null;
      }

      const audioBuffer = Buffer.from(await audioResponse.arrayBuffer());
      const mimeType = audioResponse.headers.get('content-type') || 'audio/ogg';
      const ext = this.getExtension(mimeType);

      return this.sendToWhisper(audioBuffer, `audio.${ext}`, mimeType);
    } catch (error) {
      this.logger.error(`Erro ao transcrever áudio de URL: ${error}`);
      return null;
    }
  }

  /**
   * Transcreve um áudio a partir de base64 (ex: gravação do atendente).
   * Suporta prefixos como:
   *   - data:audio/ogg;base64,...
   *   - data:audio/webm;codecs=opus;base64,...
   */
  async transcribeFromBase64(base64Data: string, mimeType = 'audio/ogg'): Promise<string | null> {
    if (!this.isConfigured()) {
      this.logger.warn('Transcrição ignorada: AI_API_KEY não configurada');
      return null;
    }

    try {
      // Extrair mimeType real do prefixo data URI (se presente)
      const dataUriMatch = base64Data.match(/^data:([^;]+)(?:;[^;]*)*;base64,/);
      if (dataUriMatch) {
        mimeType = dataUriMatch[1] ?? mimeType; // ex: "audio/webm" ou "audio/ogg"
      }

      // Remover TODO o prefixo data URI (qualquer variante)
      const cleanBase64 = base64Data.replace(/^data:[^,]+,/, '');
      const audioBuffer = Buffer.from(cleanBase64, 'base64');

      this.logger.log(
        `Base64 decode: ${(audioBuffer.length / 1024).toFixed(1)}KB, mime=${mimeType}`,
      );

      const ext = this.getExtension(mimeType);
      return this.sendToWhisper(audioBuffer, `audio.${ext}`, mimeType);
    } catch (error) {
      this.logger.error(`Erro ao transcrever áudio base64: ${error}`);
      return null;
    }
  }

  /**
   * Envia o buffer de áudio para a Groq Whisper API.
   */
  private async sendToWhisper(
    audioBuffer: Buffer,
    filename: string,
    mimeType: string,
  ): Promise<string | null> {
    try {
      this.logger.log(
        `Enviando para Whisper: ${filename}, ${(audioBuffer.length / 1024).toFixed(1)}KB, mime=${mimeType}`,
      );

      // Construir FormData (Node.js 18+ tem FormData nativo)
      const formData = new FormData();
      const blob = new Blob([audioBuffer as unknown as BlobPart], { type: mimeType });
      formData.append('file', blob, filename);
      formData.append('model', this.model);
      formData.append('language', 'pt');
      formData.append('response_format', 'json');

      const response = await fetch(this.whisperUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: formData,
        signal: AbortSignal.timeout(60000), // 60s timeout para áudios longos
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'unknown');
        this.logger.error(`Whisper API error: ${response.status} — ${errorText}`);
        return null;
      }

      const json = (await response.json()) as { text?: string };
      const transcription = json.text?.trim();

      if (!transcription) {
        this.logger.warn('Whisper retornou texto vazio');
        return null;
      }

      this.logger.log(
        `Transcrição OK: "${transcription.substring(0, 80)}${transcription.length > 80 ? '...' : ''}"`,
      );
      return transcription;
    } catch (error) {
      this.logger.error(`Erro na chamada Whisper: ${error}`);
      return null;
    }
  }

  /**
   * Transcreve e salva a transcrição no campo content da mensagem.
   * Chamado assincronamente após salvar a mensagem.
   */
  async transcribeAndSave(messageId: string, audioSource: string, isBase64 = false): Promise<void> {
    try {
      const transcription = isBase64
        ? await this.transcribeFromBase64(audioSource)
        : await this.transcribeFromUrl(audioSource);

      if (!transcription) {
        this.logger.warn(`Sem transcrição para mensagem ${messageId}`);
        return;
      }

      // Buscar mensagem atual para preservar content existente
      const message = await this.prisma.message.findUnique({
        where: { id: messageId },
        select: { content: true },
      });

      if (!message) {
        this.logger.warn(`Mensagem ${messageId} não encontrada para salvar transcrição`);
        return;
      }

      const currentContent = (message.content as Record<string, unknown>) || {};
      const updatedContent = {
        ...currentContent,
        transcription,
      };

      await this.prisma.message.update({
        where: { id: messageId },
        data: { content: updatedContent as any },
      });

      this.logger.log(`Transcrição salva para mensagem ${messageId}`);
    } catch (error) {
      this.logger.error(`Erro ao salvar transcrição para ${messageId}: ${error}`);
    }
  }

  /**
   * Retorna extensão de arquivo baseada no mime type.
   */
  private getExtension(mimeType: string): string {
    const map: Record<string, string> = {
      'audio/ogg': 'ogg',
      'audio/mpeg': 'mp3',
      'audio/mp4': 'm4a',
      'audio/wav': 'wav',
      'audio/webm': 'webm',
      'audio/x-m4a': 'm4a',
      'audio/aac': 'aac',
      'audio/opus': 'opus',
      'audio/ogg; codecs=opus': 'ogg',
    };
    return map[mimeType.toLowerCase()] ?? 'ogg';
  }
}
