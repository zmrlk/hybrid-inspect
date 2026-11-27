/**
 * Shared contract between all tracks. Changing a name or a shape requires a
 * `[KONTRAKT]` comment in MOJE-114 first.
 */

export const PHOTO_CHECKS = ['OK', 'BLURRY', 'SUBJECT_NOT_VISIBLE', 'NAMEPLATE_UNREADABLE'] as const;
export type PhotoCheck = (typeof PHOTO_CHECKS)[number];
export const PRIVACY_STATES = ['CLEAN', 'PERSONAL_DATA'] as const;
export type PrivacyState = (typeof PRIVACY_STATES)[number];
export const FINDING_KINDS = ['face', 'name_badge', 'id_document', 'phone_number', 'email', 'address', 'other'] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];
export const GRID_CELLS = ['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom', 'bottom-right'] as const;
export type GridCell = (typeof GRID_CELLS)[number];
/** `cell` is null when the finding comes from the note, not from the image. */
export interface PrivacyFinding { kind: FindingKind; description: string; cell: GridCell | null }
export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type Severity = (typeof SEVERITIES)[number];
export interface ServiceCard {
  equipment: string | null; serialNumber: string | null; symptom: string | null;
  workDone: string | null; nextStep: string | null; severity: Severity | null;
}
export interface LocalReview { photoCheck: PhotoCheck; privacy: PrivacyState; findings: PrivacyFinding[]; card: ServiceCard }
/** Must come from the SDK `inferenceSource` (or be `manual` / `demo_fixture`), never guessed. */
export type AiOrigin = 'on_device' | 'in_cloud' | 'manual' | 'demo_fixture';
/** `bytesSent` is the size of the serialized request bodies sent to the cloud; absent for on-device runs. */
export interface AiRun<T> { data: T; origin: AiOrigin; ms: number; bytesSent?: number }
export interface MaskBox { x: number; y: number; width: number; height: number } // image pixels, not screen pixels
/** `approvedAt` is an ISO 8601 UTC timestamp; `imageSha256` is lowercase hex of the masked image bytes. */
/** How the masked export was cleared: a clean model re-check, or the technician confirming masks the model still doubted. */
export type PrivacyCheck = 'model_clean' | 'technician_confirmed';
export interface ApprovedPayload { version: string; card: ServiceCard; image: Blob; imageSha256: string; approvedAt: string; privacyCheck: PrivacyCheck }
export const WARRANTY_STATUSES = ['COVERED', 'NOT_COVERED', 'NEEDS_REVIEW', 'INSUFFICIENT_EVIDENCE'] as const;
export type WarrantyStatus = (typeof WARRANTY_STATUSES)[number];
export interface PartLine { partNumber: string; name: string; inStock: number; priceEur: number }
/** `pdfPage` is 1-based. */
export interface WarrantyVerdict {
  status: WarrantyStatus; reason: string; pdfPage: number | null; quote: string | null;
  parts: PartLine[]; repairSteps: string[]; missingEvidence: string[];
}
export type LocalModelStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';
export interface InspectionGateway {
  localModelStatus(): Promise<LocalModelStatus>;
  /** Must run inside a user gesture; may download the model for minutes. */
  prepareLocalModel(onProgress: (fraction: number) => void): Promise<void>;
  /** ONLY_ON_DEVICE. Never sends the image or the note to the network. */
  reviewLocally(image: Blob, note: string): Promise<AiRun<LocalReview>>;
  /** Explicit-consent path for browsers without the local model: the image leaves the device. */
  reviewInCloudWithConsent(image: Blob, note: string): Promise<AiRun<LocalReview>>;
  /** ONLY_IN_CLOUD. Receives only the approved, masked payload. */
  resolveWarranty(payload: ApprovedPayload): Promise<AiRun<WarrantyVerdict>>;
}
