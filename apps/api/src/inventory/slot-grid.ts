import { createHash } from 'node:crypto';
import type { AvailabilityCell, CanonicalSlotRange } from '../../../../packages/contracts/src';

export class InventoryError extends Error {
  constructor(public readonly code: string, public readonly status: number, public readonly slots: readonly (CanonicalSlotRange & {status?:AvailabilityCell['status'];sourceChannel?:string})[] = []) { super(code); }
}
export function minute(time: string, end = false): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new InventoryError('INVALID_SLOT', 422);
  const [hour, min] = time.split(':').map(Number);
  const value = hour! * 60 + min!;
  return end && value === 0 ? 1440 : value;
}
export function time(minute: number): string {
  return minute === 1440 ? '00:00' : String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
}
export function validDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new InventoryError('INVALID_SLOT', 422);
}
export function businessToday(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}
export function dayKey(slot: Pick<CanonicalSlotRange, 'propertyId' | 'resourceId' | 'date'>): string {
  return JSON.stringify([slot.propertyId, slot.resourceId, slot.date]);
}
export function canonicalSlots(slots: readonly CanonicalSlotRange[]): CanonicalSlotRange[] {
  if (!slots.length || slots.length > 100) throw new InventoryError('BAD_REQUEST', 400);
  const sorted = slots.map(slot => {
    validDate(slot.date);
    if (!slot.resourceId || slot.resourceId.length > 64 || minute(slot.startTime) >= minute(slot.endTime, true)) throw new InventoryError('INVALID_SLOT', 422);
    return { propertyId: slot.propertyId, resourceId: slot.resourceId, date: slot.date, startTime: slot.startTime, endTime: slot.endTime };
  }).sort((a, b) => dayKey(a).localeCompare(dayKey(b)) || minute(a.startTime) - minute(b.startTime));
  for (let i = 1; i < sorted.length; i++) {
    const previous = sorted[i - 1]!, current = sorted[i]!;
    if (dayKey(previous) === dayKey(current) && minute(previous.endTime, true) > minute(current.startTime)) throw new InventoryError('INVALID_SLOT', 422);
  }
  return sorted;
}
export function fingerprint(kind: string, slots: readonly CanonicalSlotRange[]): string {
  return createHash('sha256').update(JSON.stringify({ kind, slots: canonicalSlots(slots) })).digest('hex');
}
