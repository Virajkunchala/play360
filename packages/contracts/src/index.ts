import { z } from 'zod';

export const providerSchema = z.enum(['playo', 'khelomore']);
export type ProviderKey = z.infer<typeof providerSchema>;
export const environmentSchema = z.enum(['local', 'sandbox', 'production']);
export type AppEnvironment = z.infer<typeof environmentSchema>;
export const capabilitySchema = z.enum([
  'discovery', 'availability', 'reserve', 'confirm', 'createBooking',
  'cancelBooking', 'cancelOrder', 'block', 'release', 'mapBooking',
]);
export type Capability = z.infer<typeof capabilitySchema>;

export interface IntegrationScope {
  credentialId?: string;
  organizationId: string;
  integrationId: string;
  provider: ProviderKey;
  environment: AppEnvironment;
  propertyIds: readonly string[];
  permissions: readonly string[];
}

export interface PropertyView {
  id: string;
  name: string;
  timezone: string;
  currency: string;
  inventoryMode: 'managed' | 'external';
}
export interface ResourceView {
  id: string;
  name: string;
  sports: string[];
  active: boolean;
  slotMinutes: number;
  openingTime: string;
  closingTime: string;
}
export interface CanonicalSlotRange {
  propertyId: string;
  resourceId: string;
  date: string;
  startTime: string;
  endTime: string;
}
export interface AvailabilityCell extends CanonicalSlotRange {
  status: 'available' | 'held' | 'booked' | 'blocked' | 'closed';
  sourceChannel?: string;
  externalReference?: string;
  priceMinor?: number;
}
export interface BookingCommand {
  scope: IntegrationScope;
  externalReference: string;
  slots: readonly CanonicalSlotRange[];
  payment?: { amountMinor: number; currency: string; collectedBy: string };
  // Caller must explicitly provide an agreed hold duration; no provider default is assumed.
  holdSeconds?: number;
  customer?: { name: string; mobile: string; email?: string };
  providerMetadata?: Record<string,unknown>;
}
export interface BookingResult {
  bookingId: string;
  status: 'confirmed' | 'cancelled';
}
export interface HoldResult {
  orderId: string;
  status: 'held' | 'confirmed' | 'cancelled' | 'expired';
}
export interface BlockResult {
  slot: CanonicalSlotRange;
  result: 'blocked' | 'unavailable';
  blockId?: string;
  status?: AvailabilityCell['status'];
  sourceChannel?: string;
}

export interface InventoryBackend {
  readonly key: string;
  readonly implementedCapabilities: ReadonlySet<Capability>;
  availability(scope: IntegrationScope, propertyId: string, date: string): Promise<readonly AvailabilityCell[]>;
  createBooking(command: BookingCommand): Promise<BookingResult>;
  reserve(command: BookingCommand): Promise<HoldResult>;
  confirm(scope: IntegrationScope, orderIds: readonly string[]): Promise<readonly BookingResult[]>;
  cancelBooking(scope: IntegrationScope, reference: string): Promise<BookingResult>;
  cancelOrder(scope: IntegrationScope, orderIds: readonly string[]): Promise<void>;
  block(scope: IntegrationScope, slots: readonly CanonicalSlotRange[]): Promise<readonly BlockResult[]>;
  release(scope: IntegrationScope, slots: readonly (CanonicalSlotRange & { blockId?: string })[]): Promise<{ released: number; notFound: number }>;
}

// Declarations are contract metadata, not proof that routes/backend operations exist.
export interface ProviderAdapter {
  readonly key: ProviderKey;
  readonly version: string;
  readonly declaredCapabilities: ReadonlySet<Capability>;
  readonly implementedCapabilities: ReadonlySet<Capability>;
  readonly certified: boolean;
  readonly direction: 'inbound';
}

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const propertyConfigSchema = z.object({
  version: z.number().int().positive(),
  modules: z.object({
    offlineBookings: z.boolean(),
    staffBlocks: z.boolean(),
    memberships: z.literal(false), // baseline profile; core activation resolves membership_settings override
    reporting: z.boolean(),
  }).strict(),
  bookingHorizonDays: z.number().int().min(1).max(365),
}).strict();
export const fixtureSchema = z.object({
  fixtureVersion: z.literal(1),
  organizations: z.array(z.object({
    id: z.string().uuid(),
    name: z.string().min(1),
    properties: z.array(z.object({
      id: z.string().uuid(),
      name: z.string().min(1),
      timezone: z.literal('Asia/Kolkata'),
      currency: z.literal('INR'),
      config: propertyConfigSchema,
      resources: z.array(z.object({
        id: z.string().min(1).max(64),
        name: z.string().min(1),
        sports: z.array(z.string().regex(/^[a-z_]+$/)).min(1),
        active: z.boolean(),
        slotMinutes: z.number().int().min(1).max(1440),
        openingTime: timeSchema,
        closingTime: timeSchema,
        rateMinor: z.number().int().min(0),
      }).strict()).min(1),
      integrations: z.array(z.object({
        id: z.string().uuid(),
        provider: providerSchema,
        enabled: z.boolean(),
        flow: z.enum(['order', 'direct']),
      }).strict()),
    }).strict()).min(1),
  }).strict()).min(1),
}).strict();
export type PropertyFixture = z.infer<typeof fixtureSchema>;

