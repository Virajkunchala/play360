import { BadRequestException, Controller, ForbiddenException, Get, Param, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { CatalogService } from './catalog.service';
import { ApiKeyGuard, type ScopedRequest } from '../identity/api-key.guard';
import { ProviderRegistry } from '../integrations/registry/provider-registry';
import { ManagedInventoryBackend } from '../inventory/managed-inventory';
import { Query } from '@nestjs/common';

@Controller('foundation/:provider')
@UseGuards(ApiKeyGuard)
export class FoundationController {
  constructor(private readonly catalog: CatalogService, private readonly registry: ProviderRegistry, private readonly inventory: ManagedInventoryBackend) {}
  @Get('properties/:propertyId/availability')
  async availability(@Req() request: ScopedRequest, @Param('propertyId') rawId: string, @Query('date') date: string) {
    const parsed = z.string().uuid().safeParse(rawId);
    if (!parsed.success || typeof date !== 'string') throw new BadRequestException();
    return { slots: await this.inventory.availability(request.integrationScope!, parsed.data, date) };
  }
  @Get('properties')
  async properties(@Req() request: ScopedRequest) {
    return { properties: await this.catalog.properties(request.integrationScope!) };
  }
  @Get('properties/:propertyId/resources')
  async resources(@Req() request: ScopedRequest, @Param('propertyId') rawId: string) {
    const parsed = z.string().uuid().safeParse(rawId);
    if (!parsed.success) throw new BadRequestException();
    return { resources: await this.catalog.resources(request.integrationScope!, parsed.data) };
  }
  @Get('capabilities')
  capabilities(@Req() request: ScopedRequest) {
    const scope = request.integrationScope!;
    if (!scope.permissions.includes('integration:inspect')) throw new ForbiddenException();
    return this.registry.describe(scope.provider);
  }
}

