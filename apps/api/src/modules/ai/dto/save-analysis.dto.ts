import { IsString, IsNotEmpty, IsOptional, IsInt, Min } from 'class-validator';

export class SaveAnalysisDto {
  @IsString()
  @IsNotEmpty()
  conversationId: string;

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  contentHtml: string;

  @IsString()
  @IsNotEmpty()
  contentPlain: string;

  @IsInt()
  @Min(0)
  messageCount: number;

  @IsString()
  @IsOptional()
  sentiment?: string;

  @IsString()
  @IsOptional()
  periodStart?: string;

  @IsString()
  @IsOptional()
  periodEnd?: string;
}
