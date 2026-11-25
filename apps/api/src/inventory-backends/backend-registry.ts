import { Injectable } from '@nestjs/common';
import type { InventoryBackend } from '../../../../packages/contracts/src';
import { ManagedInventoryBackend } from '../inventory/managed-inventory';

@Injectable()
export class InventoryBackendRegistry {
  private readonly backends = new Map<string, InventoryBackend>();
  constructor(managed: ManagedInventoryBackend) { this.register(managed); }
  register(backend: InventoryBackend): void {
    if (this.backends.has(backend.key)) throw new Error('Duplicate inventory backend');
    this.backends.set(backend.key, backend);
  }
  resolve(key: string): InventoryBackend {
    const backend = this.backends.get(key);
    if (!backend) throw new Error('Inventory backend is not implemented');
    return backend;
  }
}

