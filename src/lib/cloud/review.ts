import { GoogleAIBackend, InferenceMode, getAI, getGenerativeModel, type GenerativeModel } from 'firebase/ai';
import type { AiRun, LocalReview } from '../contracts';
import { InvalidModelOutputError, parseLocalReview } from '../contracts.validate';
import { LOCAL_REVIEW_SCHEMA, downscale } from '../ai/local';
import { observePhotoRequests } from '../ai/photoRequests';
import { blobToPart } from '../ai/onDevice';
import { localReviewPrompt } from '../ai/prompts/local';
import { maskSource } from '../privacy/payload';

export const DEFAULT_CLOUD_REVIEW_MODEL = 'gemini-3.5-flash-lite';

/** Text the consent button must show; in this mode the raw photo leaves the device. */
export const CLOUD_REVIEW_CONSENT_TEXT =
  'This browser cannot run the on-device model. To continue, your photo and note will be sent to a Google cloud model. '
  + 'The photo is sent unmasked, so anything visible in it, including personal data, leaves this device.';

export class ConsentRequiredError extends Error {
  constructor() {
    super('Cloud review needs your consent first, because the photo leaves this device.');
    this.name = 'ConsentRequiredError';
  }
}

// Consent is bound to the exact Blob the user saw; a new or edited photo needs a new click.
const consented = new WeakSet<Blob>();

/** Call only from the click handler of the button that shows {@link CLOUD_REVIEW_CONSENT_TEXT}. */
export function grantCloudReviewConsent(image: Blob): void {
  consented.add(image);
}

/** Cloud model with the same JSON Schema as the on-device review; always ONLY_IN_CLOUD, never ONLY_ON_DEVICE. */
export async function createCloudReviewModel(modelName = DEFAULT_CLOUD_REVIEW_MODEL): Promise<GenerativeModel> {
  const { firebaseApp, assertCloudConfigured } = await import('../firebase/app');
  assertCloudConfigured();
  return getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: modelName,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: LOCAL_REVIEW_SCHEMA, temperature: 0 },
    },
  });
}

/**
 * The on-device review (same prompt and schema) run in the cloud for browsers without the local
 * model. The raw-photo-stays-local promise does not hold here, which is why consent is required.
 * @throws ConsentRequiredError before any network call when consent was not granted for this image.
 * @throws InvalidModelOutputError when the answer is not `LocalReview` or did not run in the cloud.
 */
export async function reviewInCloudWithConsent(
  image: Blob,
  note: string,
  model?: Pick<GenerativeModel, 'generateContent'>,
): Promise<AiRun<LocalReview>> {
  if (!consented.has(image)) throw new ConsentRequiredError();
  return runCloudReview(image, localReviewPrompt(note), model);
}

/**
 * Re-check of a masked export in the cloud, for the consent path where no local model exists.
 * The consent given for the original photo covers its export, since that photo already left the
 * device; the prompt is the masked one, where black rectangles are deliberate.
 * @throws ConsentRequiredError when the export does not come from a photo the user consented to send.
 */
export async function recheckInCloudWithConsent(
  maskedImage: Blob,
  model?: Pick<GenerativeModel, 'generateContent'>,
): Promise<AiRun<LocalReview>> {
  const source = maskSource(maskedImage);
  if (!source || !consented.has(source)) throw new ConsentRequiredError();
  return runCloudReview(maskedImage, localReviewPrompt('', true), model);
}

async function runCloudReview(image: Blob, prompt: string, model?: Pick<GenerativeModel, 'generateContent'>): Promise<AiRun<LocalReview>> {
  const photo = await blobToPart(await downscale(image));
  const parts = [photo, { type: 'text' as const, text: prompt }];
  const cloud = model ?? (await createCloudReviewModel());
  const request = { contents: [{ role: 'user' as const, parts }] };
  let bytesSent: number | undefined = 0;
  const stopCounting = observePhotoRequests((images, bytes) => {
    // A cloud review has one POST. Concurrent reviews of identical pixels cannot be attributed individually.
    if (images.includes(photo.inlineData.data)) bytesSent = bytesSent === 0 ? bytes : undefined;
  });
  const start = performance.now();
  try {
    const { response } = await cloud.generateContent(request);
    if (response.inferenceSource !== 'in_cloud') {
      throw new InvalidModelOutputError(`expected in_cloud inference, got ${String(response.inferenceSource)}`, response.inferenceSource);
    }
    return { data: parseLocalReview(response.text()), origin: response.inferenceSource, ms: Math.round(performance.now() - start), bytesSent };
  } finally {
    stopCounting();
  }
}
