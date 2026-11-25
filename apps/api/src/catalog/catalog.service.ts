import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import type { IntegrationScope, PropertyView, ResourceView } from '../../../../packages/contracts/src';
import { DATABASE } from '../database.module';

@Injectable()
export class CatalogService {
  constructor(@Inject(DATABASE) private readonly pool: Pool) {}
  private authorize(scope: IntegrationScope, propertyId?: string): void {
    if (!scope.permissions.includes('catalog:read')) throw new ForbiddenException();
    if (propertyId && !scope.propertyIds.includes(propertyId)) throw new ForbiddenException();
  }
  async properties(scope: IntegrationScope): Promise<PropertyView[]> {
    this.authorize(scope);
    const result = await this.pool.query<PropertyView>(
      `SELECT p.id,p.name,p.timezone,p.currency,p.inventory_mode AS "inventoryMode"
       FROM properties p JOIN integration_properties ip ON ip.property_id=p.id AND ip.organization_id=p.organization_id
       WHERE ip.organization_id=$1 AND ip.integration_id=$2 AND p.id=ANY($3::uuid[]) ORDER BY p.id LIMIT 100`,
      [scope.organizationId, scope.integrationId, scope.propertyIds]);
    return result.rows;
  }
  async resources(scope: IntegrationScope, propertyId: string): Promise<ResourceView[]> {
    this.authorize(scope, propertyId);
    if (!(await this.properties(scope)).some(property => property.id === propertyId)) throw new NotFoundException();
    const result = await this.pool.query<ResourceView>(
      `SELECT r.id,r.name,r.active,s.slot_minutes AS "slotMinutes",
          to_char(s.opening_time,'HH24:MI') AS "openingTime",to_char(s.closing_time,'HH24:MI') AS "closingTime",
          ARRAY(SELECT rs.sport FROM resource_sports rs
            WHERE rs.organization_id=r.organization_id AND rs.property_id=r.property_id AND rs.resource_id=r.id ORDER BY rs.sport) AS sports
       FROM resources r JOIN property_configuration_versions c ON c.organization_id=r.organization_id AND c.property_id=r.property_id AND c.state='active'
       JOIN resource_schedules s ON s.organization_id=r.organization_id AND s.property_id=r.property_id
          AND s.resource_id=r.id AND s.configuration_version=c.version
       WHERE r.organization_id=$1 AND r.property_id=$2 ORDER BY r.id LIMIT 200`,
      [scope.organizationId, propertyId]);
    return result.rows; // Deliberate operational projection: no rates or payments.
  }
}

