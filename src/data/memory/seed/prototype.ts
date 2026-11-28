import type { SharedCase, WarrantyClaim } from '../../../domain';

export const PROTOTYPE_CASE_CODES = {
  case_hp_0001: 'C-2284', case_es_0002: 'C-2288', case_ip_0003: 'C-2291',
} as const;

/** The dispatcher's saved queue at handover. Visit status belongs to the technician's earlier itinerary. */
export const PROTOTYPE_QUEUE = {
  'C-2291': { state: 'Unread', badge: 'STOP · SR-04', partner: 'Rivera Service', evidence: '5/5', slaHours: 46, reason: 'Dry-running · Pump locked out' },
  'C-2290': { state: 'Returned', badge: 'Missing photo', partner: 'Northgate', evidence: '3/5', slaHours: 4, reason: 'Glare on nameplate' },
  'C-2288': { state: 'Taken · E. Rostova', badge: 'Fixed', partner: 'Rivera Service', evidence: '5/5', slaHours: 41, reason: 'Gasket BRV-GSK-58 restock' },
  'C-2284': { state: 'Closed', badge: 'Fixed', partner: 'Rivera Service', evidence: '5/5', slaHours: 39, reason: 'Coil cleaned · ΔT 5.1 K' },
} as const;

/** Suggested text for the demo composer. Only sending it creates a message. */
export const PROTOTYPE_REPLY = {
  'C-2284': 'Procedure FA-104 verified (ΔT 11.2 K → 5.1 K, E-HP cleared). Warranty valid to 2029; case C-2284 ready to close.',
} as const;

/** A fixture revision, used only to retire the opening queue snapshot after the first edit. */
export function prototypeRevision(c: SharedCase, claim?: WarrantyClaim): string {
  // Firestore does not preserve map key order.
  const fields = JSON.stringify([c.id, c.decision, c.claimId, claim ?? null], (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < fields.length; i++) hash = Math.imul(hash ^ fields.charCodeAt(i), 0x01000193);
  return 'prototype-v2-' + (hash >>> 0).toString(16);
}

export function prototypeQueueEntry(c: SharedCase, claim?: WarrantyClaim) {
  if (!Object.hasOwn(PROTOTYPE_QUEUE, c.id) || c.decision?.origin !== 'demo_fixture'
    || !c.payload.version.startsWith('prototype-v2-') || c.payload.version !== prototypeRevision(c, claim)) return undefined;
  return PROTOTYPE_QUEUE[c.id as keyof typeof PROTOTYPE_QUEUE];
}
