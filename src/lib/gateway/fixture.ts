import type {
  AiRun, ApprovedPayload, InspectionGateway, LocalModelStatus, LocalReview, WarrantyVerdict,
} from '../contracts';

/** Tags in the note pick a fixture case; no tag means a clean nameplate. */
export const FIXTURE_TAGS = { badge: '#badge', blurry: '#blurry', error: '#error' } as const;

const DELAY_MS = 800;

const CLEAN_CARD = {
  equipment: 'HX-200 air compressor',
  serialNumber: 'HX200-0042-SYN',
  symptom: 'Pressure drops below 6 bar after 10 minutes',
  workDone: 'Inspected intake valve',
  nextStep: 'Replace intake valve seal',
  severity: 'MEDIUM',
} as const;

export const FIXTURE_REVIEWS: Record<'clean' | 'badge' | 'blurry', LocalReview> = {
  clean: { photoCheck: 'OK', privacy: 'CLEAN', findings: [], card: { ...CLEAN_CARD } },
  badge: {
    photoCheck: 'OK',
    privacy: 'PERSONAL_DATA',
    findings: [{ kind: 'name_badge', description: 'Employee badge with a name visible next to the nameplate', cell: 'bottom-right' }],
    card: { ...CLEAN_CARD },
  },
  blurry: {
    photoCheck: 'BLURRY',
    privacy: 'CLEAN',
    findings: [],
    card: { equipment: null, serialNumber: null, symptom: 'Pressure drops below 6 bar after 10 minutes', workDone: null, nextStep: 'Retake the photo', severity: null },
  },
};

export const FIXTURE_VERDICT: WarrantyVerdict = {
  status: 'COVERED',
  reason: 'Seal wear within 24 months is covered under section 3.2.',
  pdfPage: 2,
  quote: 'Seals and gaskets are covered for 24 months from installation.',
  parts: [{ partNumber: 'HX-SEAL-07', name: 'Intake valve seal', inStock: 4, priceEur: 18.5 }],
  repairSteps: ['Depressurise the tank', 'Remove the intake valve cover', 'Replace the seal', 'Run a 10 minute pressure test'],
  missingEvidence: [],
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Offline stand-in for the real gateway: hard-coded synthetic data, no network, no model. */
export class FixtureGateway implements InspectionGateway {
  constructor(private readonly delayMs = DELAY_MS) {}

  async localModelStatus(): Promise<LocalModelStatus> {
    return 'available';
  }

  async prepareLocalModel(onProgress: (fraction: number) => void): Promise<void> {
    onProgress(1);
  }

  reviewLocally(_image: Blob, note: string): Promise<AiRun<LocalReview>> {
    return this.review(note);
  }

  reviewInCloudWithConsent(_image: Blob, note: string): Promise<AiRun<LocalReview>> {
    return this.review(note);
  }

  async resolveWarranty(_payload: ApprovedPayload): Promise<AiRun<WarrantyVerdict>> {
    return this.run(() => structuredClone(FIXTURE_VERDICT));
  }

  private review(note: string): Promise<AiRun<LocalReview>> {
    return this.run(() => {
      if (note.includes(FIXTURE_TAGS.error)) throw new Error('Fixture error case requested by the note');
      const key = note.includes(FIXTURE_TAGS.badge) ? 'badge' : note.includes(FIXTURE_TAGS.blurry) ? 'blurry' : 'clean';
      return structuredClone(FIXTURE_REVIEWS[key]);
    });
  }

  private async run<T>(make: () => T): Promise<AiRun<T>> {
    const start = performance.now();
    await wait(this.delayMs);
    return { data: make(), origin: 'demo_fixture', ms: Math.round(performance.now() - start) };
  }
}
