import {
  GoogleAIBackend, InferenceMode, InferenceSource, getAI, getGenerativeModel,
  type GenerativeModel, type LanguageModelCreateOptions, type Part,
} from 'firebase/ai';
import { firebaseApp } from '../firebase/app';
import type { LocalModelStatus } from '../contracts';

/** Thrown instead of calling the model when on-device inference cannot be guaranteed. */
export class OnDeviceUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OnDeviceUnavailableError';
  }
}

export const CREATE_OPTIONS: LanguageModelCreateOptions = {
  expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

interface LanguageModelGlobal {
  availability(options: LanguageModelCreateOptions): Promise<LocalModelStatus>;
}

// Reads the same object as the SDK's chromeAdapterFactory (window first), so the guard and the SDK cannot disagree.
function languageModel(): LanguageModelGlobal | undefined {
  const scope = typeof window === 'undefined' ? globalThis : window;
  return (scope as { LanguageModel?: LanguageModelGlobal }).LanguageModel;
}

export async function localModelStatus(): Promise<LocalModelStatus> {
  const lm = languageModel();
  return lm ? lm.availability(CREATE_OPTIONS) : 'unavailable';
}

/**
 * Builds an ONLY_ON_DEVICE model. SDK 13.4.0 skips the Chrome adapter when `LanguageModel`
 * is missing (or in its Node build) and then sends ONLY_ON_DEVICE requests to the cloud, so
 * both cases must fail here. The local model ignores `generationConfig.responseSchema`; the JSON schema goes
 * in `promptOptions.responseConstraint`.
 */
export function onDeviceModel(responseConstraint: object): GenerativeModel {
  if (!languageModel()) {
    throw new OnDeviceUnavailableError('This browser has no on-device LanguageModel API (Chrome with Gemini Nano required).');
  }
  const model = getGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { createOptions: CREATE_OPTIONS, promptOptions: { responseConstraint } },
  });
  // Without a Chrome adapter (e.g. the SDK's Node build) ONLY_ON_DEVICE also falls through to the cloud.
  const adapter = (model as unknown as { chromeAdapter?: { mode?: string } }).chromeAdapter;
  if (adapter?.mode !== InferenceMode.ONLY_ON_DEVICE) {
    throw new OnDeviceUnavailableError('Firebase AI Logic did not attach the on-device adapter.');
  }
  return model;
}

export interface OnDeviceResult { text: string; ms: number; origin: 'on_device' }

/** Rejects any response whose `inferenceSource` is not on-device, so a cloud answer is never shown as local. */
export async function generateOnDevice(
  model: GenerativeModel, parts: Part[], readText: (response: { text(): string }) => string = response => response.text(),
): Promise<OnDeviceResult> {
  const start = performance.now();
  const { response } = await model.generateContent({ contents: [{ role: 'user', parts }] });
  if (response.inferenceSource !== InferenceSource.ON_DEVICE) {
    throw new OnDeviceUnavailableError(`Expected on-device inference, got ${String(response.inferenceSource)}.`);
  }
  return { text: readText(response), origin: response.inferenceSource, ms: Math.round(performance.now() - start) };
}

export async function blobToPart(blob: Blob): Promise<Extract<Part, { type: 'inlineData' }>> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return { type: 'inlineData', inlineData: { mimeType: blob.type, data: btoa(binary) } };
}
