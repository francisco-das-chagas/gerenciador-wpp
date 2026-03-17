/**
 * WhatsAppService — Facade para envio de mensagens multi-provider.
 *
 * Abstrai a seleção do provider (Meta/Z-API) e a resolução
 * de credenciais. Consumers chamam este service em vez de
 * chamar providers diretamente.
 *
 * Fluxo:
 * 1. Recebe accountId
 * 2. Busca account no banco (com provider + credentials)
 * 3. Resolve provider via Factory
 * 4. Decripta token
 * 5. Delega chamada ao provider correto
 */
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../config/prisma.service';
import { EncryptionService } from '../../../common/services/encryption.service';
import { WhatsAppProviderFactory } from '../providers/whatsapp-provider.factory';
import type {
  ProviderCredentials,
  ProviderSendTextPayload,
  ProviderSendMediaPayload,
  ProviderSendTemplatePayload,
  SendResult,
  InstanceStatus,
  IWhatsAppProvider,
} from '../providers/whatsapp-provider.interface';

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly providerFactory: WhatsAppProviderFactory,
  ) {}

  /**
   * Resolve provider e credenciais para uma conta WhatsApp.
   *
   * Centraliza a lógica de:
   * - Buscar account no banco
   * - Decriptar token
   * - Montar ProviderCredentials
   * - Selecionar provider correto
   */
  async resolveProvider(accountId: string, organizationId?: string): Promise<{
    provider: IWhatsAppProvider;
    credentials: ProviderCredentials;
  }> {
    const where: Record<string, unknown> = {
      id: accountId,
      deletedAt: null,
      isActive: true,
    };
    if (organizationId) {
      where['organizationId'] = organizationId;
    }

    const account = await this.prisma.whatsAppAccount.findFirst({ where });

    if (!account) {
      throw new NotFoundException({
        code: 'WHATSAPP_ACCOUNT_NOT_FOUND',
        message: 'Conta WhatsApp não encontrada ou inativa',
      });
    }

    const provider = this.providerFactory.getProvider(account.provider);
    const token = this.encryption.decrypt(account.accessTokenEnc);

    const credentials: ProviderCredentials = {
      identifier:
        account.provider === 'ZAPI'
          ? (account.instanceId ?? account.phoneNumberId)
          : account.phoneNumberId,
      token,
      wabaId: account.wabaId ?? undefined,
      clientToken: account.clientToken ?? undefined,
    };

    return { provider, credentials };
  }

  /**
   * Resolve provider a partir de dados já conhecidos (sem consulta ao banco).
   * Usado pelo MessageSendProcessor que já tem os dados do job.
   */
  resolveProviderDirect(
    providerType: string,
    phoneNumberId: string,
    accessTokenDecrypted: string,
    options?: { instanceId?: string; wabaId?: string; clientToken?: string },
  ): { provider: IWhatsAppProvider; credentials: ProviderCredentials } {
    const provider = this.providerFactory.getProvider(providerType);

    const credentials: ProviderCredentials = {
      identifier:
        providerType === 'ZAPI'
          ? (options?.instanceId ?? phoneNumberId)
          : phoneNumberId,
      token: accessTokenDecrypted,
      wabaId: options?.wabaId,
      clientToken: options?.clientToken,
    };

    return { provider, credentials };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // CONVENIENCE METHODS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  async sendText(
    accountId: string,
    payload: ProviderSendTextPayload,
    organizationId?: string,
  ): Promise<SendResult> {
    const { provider, credentials } = await this.resolveProvider(
      accountId,
      organizationId,
    );
    return provider.sendText(credentials, payload);
  }

  async sendTemplate(
    accountId: string,
    payload: ProviderSendTemplatePayload,
    organizationId?: string,
  ): Promise<SendResult> {
    const { provider, credentials } = await this.resolveProvider(
      accountId,
      organizationId,
    );
    return provider.sendTemplate(credentials, payload);
  }

  async sendMedia(
    accountId: string,
    payload: ProviderSendMediaPayload,
    organizationId?: string,
  ): Promise<SendResult> {
    const { provider, credentials } = await this.resolveProvider(
      accountId,
      organizationId,
    );
    return provider.sendMedia(credentials, payload);
  }

  async markAsRead(
    accountId: string,
    providerMessageId: string,
    organizationId?: string,
  ): Promise<void> {
    const { provider, credentials } = await this.resolveProvider(
      accountId,
      organizationId,
    );
    return provider.markAsRead(credentials, providerMessageId);
  }

  async getInstanceStatus(
    accountId: string,
    organizationId?: string,
  ): Promise<InstanceStatus> {
    const { provider, credentials } = await this.resolveProvider(
      accountId,
      organizationId,
    );
    return provider.getInstanceStatus(credentials);
  }
}
