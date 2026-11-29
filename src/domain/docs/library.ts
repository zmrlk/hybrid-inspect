import { normalizeText, uniqueIdentifier } from '../text';
import type { Device, DevicePack, DocLibraryEntry, FieldAction } from '../records';
import { DomainReferenceError } from '../references';
import type { DocKind, Permission } from '../vocab';

/** The device a technician stands at, as the library sees it. */
export interface DocTarget { networkId: string; manufacturer: string; model: string }

export function docTarget(device: Device, pack: DevicePack): DocTarget {
  return { networkId: device.networkId, manufacturer: pack.manufacturer, model: device.model };
}

function covers(entry: DocLibraryEntry, target: DocTarget): boolean {
  return entry.networkId === target.networkId
    && normalizeText(entry.manufacturer) === normalizeText(target.manufacturer)
    && entry.models.some((m) => normalizeText(m) === normalizeText(target.model));
}

/**
 * Why `entry` cannot back an approved field action for `target`, or null when it can. Only a
 * network-verified library document of the same manufacturer and model qualifies.
 */
export function sourceRejection(entry: DocLibraryEntry, target: DocTarget): string | null {
  if (entry.source !== 'library') return `doc ${entry.id} comes from ${entry.source}, not the network library`;
  if (entry.status !== 'verified') return `doc ${entry.id} is ${entry.status}, not verified`;
  if (entry.verifiedBy === null) return `doc ${entry.id} has no verifier`;
  if (!covers(entry, target)) return `doc ${entry.id} does not cover ${target.manufacturer} ${target.model}`;
  return null;
}

/** Verified library documents for the target, optionally of the given kinds, in library order. */
export function docsForModel(entries: readonly DocLibraryEntry[], target: DocTarget, kinds?: readonly DocKind[]): DocLibraryEntry[] {
  const verified = entries.filter(e => sourceRejection(e, target) === null);
  const brand = uniqueIdentifier(target.manufacturer, verified.map(e => e.manufacturer), 'text');
  return verified.filter(e => e.manufacturer === brand && (!kinds || kinds.includes(e.kind)));
}

/** Throws unless the action cites, by id and URL, a document that may back it for the target. */
export function checkActionSource(action: FieldAction, entries: readonly DocLibraryEntry[], target: DocTarget): void {
  const { docId, url } = action.source;
  if (docId === null) throw new DomainReferenceError(`field action ${action.id} cites no library document`);
  const entry = entries.find((e) => e.id === docId);
  if (!entry) throw new DomainReferenceError(`field action ${action.id} cites unknown doc ${docId}`);
  if (entry.url !== url) throw new DomainReferenceError(`field action ${action.id} cites ${url}, doc ${docId} is ${entry.url}`);
  const reason = sourceRejection(entry, target);
  if (reason) throw new DomainReferenceError(`field action ${action.id}: ${reason}`);
}

function needVerify(permissions: readonly Permission[]): void {
  if (!permissions.includes('library.verify')) throw new DomainReferenceError('needs library.verify');
}

/**
 * A proposed document becomes a verified library document. The proposer stays recorded; a web
 * search find enters the library only through this step.
 */
export function verifyDoc(entry: DocLibraryEntry, verifierId: string, permissions: readonly Permission[], at: string): DocLibraryEntry {
  needVerify(permissions);
  if (entry.status !== 'proposed') throw new DomainReferenceError(`doc ${entry.id} is ${entry.status}, only proposed docs are verified`);
  return { ...entry, source: 'library', status: 'verified', verifiedBy: { id: verifierId, at } };
}

/** Retired documents keep their proposer and verifier for the audit trail. */
export function retireDoc(entry: DocLibraryEntry, permissions: readonly Permission[]): DocLibraryEntry {
  needVerify(permissions);
  if (entry.status === 'retired') throw new DomainReferenceError(`doc ${entry.id} is already retired`);
  return { ...entry, status: 'retired' };
}
