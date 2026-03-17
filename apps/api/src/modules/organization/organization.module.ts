/**
 * Módulo de Organizações (tenants).
 *
 * Cada organização é um tenant isolado no sistema.
 * CRUD de organizações + gestão de membros.
 */
import { Module } from '@nestjs/common';
import { OrganizationController } from './organization.controller';
import { OrganizationService } from './organization.service';

@Module({
  controllers: [OrganizationController],
  providers: [OrganizationService],
  exports: [OrganizationService],
})
export class OrganizationModule {}
