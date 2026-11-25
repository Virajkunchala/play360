import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Pool } from 'pg';
import { transaction } from './connection';
import type { AppEnvironment, IntegrationScope } from '../../contracts/src';

const scrypt = promisify(scryptCallback);
const allowedPermissions = new Set(['catalog:read', 'integration:inspect', 'inventory:read', 'inventory:write']);
export function fastVerifier(secret:string,salt:string):string{
  // Only for our CSPRNG-generated API secrets. Never use this for staff passwords.
  return createHash('sha256').update('play360-api-key-v1:').update(salt).update(':').update(secret).digest('hex');
}
export async function deriveVerifier(secret: string, salt: string): Promise<string> {
  return (await scrypt(secret, salt, 32) as Buffer).toString('hex');
}
export async function issueKey(pool: Pool, input: {
  integrationId: string; propertyIds: string[]; label: string;
  environment: AppEnvironment; permissions?: string[]; expiresAt?: Date;
}): Promise<{ id: string; key: string }> {
  const permissions = input.permissions ?? ['catalog:read', 'integration:inspect'];
  if (!input.label.trim() || input.label.length > 100) throw new Error('Key label required (max 100 characters)');
  if (!input.propertyIds.length || new Set(input.propertyIds).size !== input.propertyIds.length) throw new Error('Unique property scopes required');
  if (!permissions.length || permissions.some(permission => !allowedPermissions.has(permission))) throw new Error('Unsupported credential permission');
  if (input.expiresAt && (!Number.isFinite(input.expiresAt.getTime()) || input.expiresAt <= new Date())) throw new Error('Key expiry must be in the future');
  const selector = randomBytes(12).toString('hex');
  const secret = randomBytes(32).toString('base64url');
  const salt = randomBytes(16).toString('hex');
  const verifier = await deriveVerifier(secret, salt);
  const id = randomUUID();
  await transaction(pool, async client => {
    const integration = await client.query<{ organization_id: string }>(
      'SELECT organization_id FROM partner_integrations WHERE id=$1 AND environment=$2 AND enabled=true FOR SHARE',
      [input.integrationId, input.environment]);
    const organizationId = integration.rows[0]?.organization_id;
    if (!organizationId) throw new Error('Enabled integration not found in this environment');
    // Composite foreign keys enforce integration/property scope even if the caller supplies a foreign property.
    await client.query(
      'INSERT INTO partner_credentials(id,organization_id,integration_id,key_selector,verifier,salt,label,permissions,expires_at,fast_verifier) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [id, organizationId, input.integrationId, selector, verifier, salt, input.label, permissions, input.expiresAt ?? null,fastVerifier(secret,salt)]);
    for (const propertyId of input.propertyIds) {
      await client.query('INSERT INTO credential_properties(credential_id,organization_id,integration_id,property_id) VALUES($1,$2,$3,$4)',
        [id, organizationId, input.integrationId, propertyId]);
    }
  });
  return { id, key: 'p360_' + selector + '.' + secret };
}

export async function authenticateKey(pool: Pool, rawKey: string, environment: AppEnvironment): Promise<IntegrationScope | null> {
  const match = /^p360_([a-f0-9]{24})\.([A-Za-z0-9_-]{43})$/.exec(rawKey);
  if (!match) return null;
  const row = (await pool.query<{
    credential_id: string; organization_id: string; integration_id: string; provider: IntegrationScope['provider'];
    environment: AppEnvironment; permissions: string[]; verifier: string; salt: string; fast_verifier:string|null;
    property_ids: string[];
  }>(`SELECT c.id AS credential_id,c.organization_id,c.integration_id,i.provider,i.environment,c.permissions,c.verifier,c.salt,c.fast_verifier,
        ARRAY(SELECT cp.property_id::text FROM credential_properties cp
          WHERE cp.credential_id=c.id ORDER BY cp.property_id) AS property_ids
      FROM partner_credentials c JOIN partner_integrations i
        ON i.id=c.integration_id AND i.organization_id=c.organization_id
      WHERE c.key_selector=$1 AND i.environment=$2 AND i.enabled
        AND c.revoked_at IS NULL AND (c.expires_at IS NULL OR c.expires_at>now())`,
    [match[1], environment])).rows[0];
  if (!row) return null;
  const computedFast=fastVerifier(match[2]!,row.salt);
  const supplied = Buffer.from(row.fast_verifier?computedFast:await deriveVerifier(match[2]!, row.salt), 'hex');
  const expected = Buffer.from(row.fast_verifier??row.verifier, 'hex');
  if (expected.length !== supplied.length || !timingSafeEqual(supplied, expected)) return null;
  if(!row.fast_verifier){
    const upgraded=await pool.query(`UPDATE partner_credentials SET fast_verifier=$2 WHERE id=$1 AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at>now())`,[row.credential_id,computedFast]);
    if(upgraded.rowCount!==1)return null;
  }
  return { credentialId: row.credential_id, organizationId: row.organization_id, integrationId: row.integration_id,
    provider: row.provider, environment: row.environment, permissions: row.permissions, propertyIds: row.property_ids };
}
export async function revokeKey(pool: Pool, id: string, environment: AppEnvironment): Promise<boolean> {
  const result = await pool.query(`UPDATE partner_credentials c SET revoked_at=COALESCE(c.revoked_at,now())
    FROM partner_integrations i WHERE c.id=$1 AND i.id=c.integration_id AND i.environment=$2`, [id, environment]);
  return result.rowCount === 1;
}

