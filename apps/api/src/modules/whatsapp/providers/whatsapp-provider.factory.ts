/**
 * WhatsAppProviderFactory — Resolve o provider correto baseado no tipo.
 *
 * Centraliza a criação/seleção de providers WhatsApp.
 * Usado pelo WhatsAppService facade e pelo MessageSendProcessor.
 */
import { Injectable, Logger } from '@nestjs/common';
import type { IWhatsAppProvider } from './whatsapp-provider.interface';
import { MetaProvider } from './meta.provider';
import { ZApiProvider } from './zapi.provider';

@Injectable()
export class WhatsAppProviderFactory {
  private readonly logger = new Logger(WhatsAppProviderFactory.name);
  private readonly providers: Map<string, IWhatsAppProvider>;

  constructor(
    private readonly metaProvider: MetaProvider,
    private readonly zapiProvider: ZApiProvider,
  ) {
    this.providers = new Map<string, IWhatsAppProvider>([
      ['META', this.metaProvider],
      ['ZAPI', this.zapiProvider],
    ]);
  }

  /**
   * Retorna o provider correto para o tipo informado.
   *
   * @param providerType 'META' | 'ZAPI'
   * @throws Error se o provider não for suportado
   */
  getProvider(providerType: string): IWhatsAppProvider {
    const provider = this.providers.get(providerType.toUpperCase());

    if (!provider) {
      this.logger.error(`Provider não suportado: ${providerType}`);
      throw new Error(
        `Provider WhatsApp "${providerType}" não é suportado. ` +
          `Valores válidos: ${[...this.providers.keys()].join(', ')}`,
      );
    }

    return provider;
  }

  /**
   * Lista todos os providers disponíveis.
   */
  getAvailableProviders(): string[] {
    return [...this.providers.keys()];
  }
}
