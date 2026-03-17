/**
 * Controller de Health Check.
 *
 * Endpoints para monitoramento (load balancer, k8s probes).
 * NÃO requer autenticação.
 */
import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Health check básico */
  @Get()
  check(): { status: string; timestamp: string } {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  /** Health check com verificação do banco */
  @Get('db')
  async checkDb(): Promise<{ status: string; db: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', db: 'connected' };
    } catch {
      return { status: 'error', db: 'disconnected' };
    }
  }
}
