import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { TranscriptionService } from './transcription.service';
import { DailyAnalysisService } from './daily-analysis.service';
import { GatewayModule } from '../gateway/gateway.module';

@Module({
  imports: [GatewayModule],
  controllers: [AiController],
  providers: [AiService, TranscriptionService, DailyAnalysisService],
  exports: [AiService, TranscriptionService, DailyAnalysisService],
})
export class AiModule {}
