import type { PoolClient } from 'pg';

export async function latestSnookerTableRate(db: PoolClient, organizationId: string, propertyId: string, resourceId: string) {
  return (await db.query<{ version: number; weekday_minor: string | null; weekend_minor: string | null }>(`
    SELECT version, weekday_minor, weekend_minor
    FROM snooker_table_rate_versions
    WHERE organization_id=$1 AND property_id=$2 AND resource_id=$3
    ORDER BY version DESC LIMIT 1`, [organizationId, propertyId, resourceId])).rows[0];
}

export async function resolveLocalRate(db: PoolClient, organizationId: string, propertyId: string, resourceId: string, sport: string, date: string) {
  const scope = [organizationId, propertyId];
  const category = (await db.query<{
    version: number; weekday_minor: string; weekend_minor: string; weekend_days: number[]; slot_minutes: number;
  }>(`SELECT version, weekday_minor, weekend_minor, weekend_days, slot_minutes FROM sport_rate_versions
    WHERE organization_id=$1 AND property_id=$2 AND sport=$3 AND channel='walk_in'
    ORDER BY version DESC LIMIT 1`, [...scope, sport])).rows[0];
  const weekend = (category?.weekend_days ?? [0, 6]).includes(new Date(date + 'T12:00:00Z').getUTCDay());
  const dayType = weekend ? 'weekend' : 'weekday';

  if (sport === 'snooker') {
    const override = await latestSnookerTableRate(db, organizationId, propertyId, resourceId);
    if (override && override.weekday_minor !== null) {
      return {
        source: 'snooker_table', version: override.version, slotMinutes: 60, dayType,
        amountMinor: Number(weekend ? override.weekend_minor : override.weekday_minor)
      };
    }
  }
  if (category) {
    return {
      source: 'sport', version: category.version, slotMinutes: category.slot_minutes, dayType,
      amountMinor: Number(weekend ? category.weekend_minor : category.weekday_minor)
    };
  }
  const legacy = (await db.query<{ version: number; amount_minor: string }>(`
    SELECT version, amount_minor FROM local_rate_versions
    WHERE organization_id=$1 AND property_id=$2 AND resource_id=$3
    ORDER BY version DESC LIMIT 1`, [...scope, resourceId])).rows[0];
  return legacy ? {
    source: 'resource', version: legacy.version, amountMinor: Number(legacy.amount_minor),
    dayType: 'legacy', slotMinutes: undefined
  } : null;
}
