/**
 * Módulo que encapsula o PrismaService para injeção de dependência.
 * Exportado globalmente para uso em qualquer módulo.
 */
import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
