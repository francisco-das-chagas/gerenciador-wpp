/**
 * DTO para alterar status de conversa.
 *
 * Transições permitidas:
 * - OPEN → CLOSED, ARCHIVED
 * - PENDING → OPEN, CLOSED
 * - CLOSED → OPEN (reabrir)
 * - ARCHIVED → OPEN (reabrir)
 */
import { IsEnum, IsNotEmpty } from 'class-validator';

export enum ConversationStatusUpdate {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  ARCHIVED = 'ARCHIVED',
}

export class UpdateStatusDto {
  @IsEnum(ConversationStatusUpdate, {
    message: `Status deve ser: ${Object.values(ConversationStatusUpdate).join(', ')}`,
  })
  @IsNotEmpty()
  status!: ConversationStatusUpdate;
}
