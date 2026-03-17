/**
 * DTO para atribuição de conversa a um atendente.
 *
 * assignedTo = null → remove atribuição (volta para fila geral).
 */
import { IsUUID, IsOptional } from 'class-validator';

export class AssignConversationDto {
  /** ID do usuário atendente (null = desatribuir) */
  @IsUUID()
  @IsOptional()
  assignedTo?: string | null;
}
