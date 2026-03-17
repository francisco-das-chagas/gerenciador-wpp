/**
 * DTO para gerenciar opt-in/opt-out de contatos (LGPD).
 *
 * O opt-in é OBRIGATÓRIO antes de enviar mensagens proativas.
 * Registra data/hora do consentimento para auditoria.
 */
import { IsBoolean, IsNotEmpty } from 'class-validator';

export class OptInDto {
  /** true = opt-in, false = opt-out */
  @IsBoolean()
  @IsNotEmpty()
  optedIn!: boolean;
}
