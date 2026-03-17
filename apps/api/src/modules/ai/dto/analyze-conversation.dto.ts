import { IsString, IsNotEmpty } from 'class-validator';

export class AnalyzeConversationDto {
  @IsString()
  @IsNotEmpty()
  conversationId: string;
}
