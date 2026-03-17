/**
 * DTO para atribuir/remover equipe de uma conversa.
 *
 * teamId = UUID → atribui à equipe
 * teamId = null  → remove da equipe
 */
import { IsOptional, IsUUID } from 'class-validator';

export class AssignTeamDto {
  @IsUUID()
  @IsOptional()
  teamId?: string | null;
}
