import { Injectable } from '@nestjs/common';
import type { Capability, ProviderAdapter, ProviderKey, InventoryBackend } from '../../../../../packages/contracts/src';

const capabilitySet = (...values: Capability[]) => new Set(values);
const declarations: readonly ProviderAdapter[] = [
  {
    key: 'playo', version: '2.0', direction: 'inbound', certified: false,
    declaredCapabilities: capabilitySet('availability','reserve','confirm','cancelOrder','createBooking','cancelBooking','mapBooking'),
    implementedCapabilities: capabilitySet('availability','reserve','confirm','cancelOrder','createBooking','cancelBooking','mapBooking'),
  },
  {
    key: 'khelomore', version: '1.0-draft', direction: 'inbound', certified: false,
    declaredCapabilities: capabilitySet('discovery','availability','createBooking','cancelBooking','block','release'),
    implementedCapabilities: capabilitySet('discovery','availability','createBooking','cancelBooking','block','release'),
  },
];
@Injectable()
export class ProviderRegistry {
  private readonly adapters = new Map<ProviderKey, ProviderAdapter>();
  constructor() { for (const adapter of declarations) this.register(adapter); }
  register(adapter: ProviderAdapter): void {
    if (this.adapters.has(adapter.key)) throw new Error('Duplicate provider adapter');
    if ([...adapter.implementedCapabilities].some(capability => !adapter.declaredCapabilities.has(capability))) {
      throw new Error('Implemented capability must be declared');
    }
    this.adapters.set(adapter.key, adapter);
  }
  describe(key: ProviderKey) {
    const adapter = this.adapters.get(key);
    if (!adapter) throw new Error('Provider not registered');
    return {
      provider: adapter.key, version: adapter.version, direction: adapter.direction,
      status: adapter.implementedCapabilities.size ? 'implemented' : 'contract-only',
      certified: adapter.certified,
      declaredCapabilities: [...adapter.declaredCapabilities],
      implementedCapabilities: [...adapter.implementedCapabilities],
    };
  }
  assertReady(key: ProviderKey, backend: Pick<InventoryBackend, 'implementedCapabilities'>, required: readonly Capability[], production: boolean): void {
    const adapter = this.adapters.get(key);
    if (!adapter || (production && !adapter.certified)) throw new Error('Provider is not ready for activation');
    for (const capability of required) {
      if (!adapter.implementedCapabilities.has(capability) || !backend.implementedCapabilities.has(capability)) {
        throw new Error('Required capability is not implemented');
      }
    }
  }
}

