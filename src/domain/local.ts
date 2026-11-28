/**
 * Device-only data (privacy class U). Nothing here has a Firestore spec: these types are stored in
 * IndexedDB on the technician's device and cross to the network only through `toSharedCase`.
 */
import type { LocalReview, MaskBox, ServiceCard } from '../lib/contracts';
import { SharedCaseSpec, type SharedCase, type SiteContact } from './records';
import { parse } from './spec';

/** Who reviewed the original photo: the on-device model, or code alone on a device without a model. */
export type ReviewSource = 'on_device' | 'code_only';

/** The case being captured right now; screens T3–T8 read and write the same draft. */
export interface ActiveCaseDraft {
  id: string;
  workOrderId: string | null;
  visitId: string | null;
  deviceId: string | null;
  rawPhoto: Blob | null;
  note: string;
  masks: MaskBox[];
  /** `source` is absent on drafts saved before it existed; only `'code_only'` opens the no-model export path. */
  review: (LocalReview & { source?: ReviewSource }) | null;
  maskedExport: Blob | null;
  card: ServiceCard;
  site: SiteContact | null;
  startedAt: string;
  updatedAt: string;
}

/** A case after approval, as the technician's device keeps it: the shared record plus what never leaves. */
export interface LocalCase {
  shared: SharedCase;
  rawPhotoKey: string;
  rawNote: string;
  localReview: LocalReview | null;
  masks: MaskBox[];
  customerId: string | null;
}

/** The technician's own customer file; the network never holds customers. */
export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  deviceIds: string[];
  history: { visitId: string; date: string; summary: string }[];
}

/**
 * The privacy boundary for cases: returns the validated shared record and nothing else.
 * Throws if any device-only field is present, so a raw note or photo key cannot be uploaded by spreading a local case.
 */
export function toSharedCase(x: unknown): SharedCase {
  return parse(SharedCaseSpec, x, '$case');
}

export function shareLocalCase(local: LocalCase): SharedCase {
  return toSharedCase(local.shared);
}
