# On-device probe: Gemini Nano through Firebase AI Logic

**Result: GREEN.** Both probes ran with `InferenceMode.ONLY_ON_DEVICE` and the SDK reported `inferenceSource = on_device`.

| | |
|---|---|
| Date | 2026-11-27, 14:40 UTC |
| Commit | `fbb4ab3` (branch `MOJE-147-nano-probe`) |
| Chrome | 158.0.8127.37, macOS, dedicated test profile outside the repo |
| Chrome flags | `prompt-api@1`, `prompt-api-multimodal-input@1` (set in the profile's `Local State`) |
| Firebase JS SDK | `firebase` 13.4.0 (`@firebase/ai` 3.1.0) |
| Device | VRAM 12124 MiB (3000 required), "Device Capable: true" in `chrome://on-device-internals` |
| How | `node scripts/nano-profile.mjs` (Chrome attached over CDP, button clicks as user gestures) |

## Steps and results

1. Fresh profile: `LanguageModel` present, `availability()` = `downloadable`.
2. "Prepare on-device model" (`initializeDeviceModel`): download finished in about 7 minutes, then `availability()` = `available`.
3. Text probe, `responseConstraint` = `{ equipment: string, severity: enum }`:
   `{"equipment": "HX-200 air compressor", "severity": "CRITICAL"}`, `inferenceSource: on_device`, 21118 ms (first call after browser start loads the model; 3482 ms in the previous run).
4. Image probe, generated 320×160 PNG with the text "HX-200" on red, `responseConstraint` = `{ dominantColor, visibleText }`:
   `{"dominantColor": "red", "visibleText": "HX-200"}`, `inferenceSource: on_device`, 3581 ms.

## Network during the on-device calls

Requests issued by the page while each probe ran: **none** (no requests to `generativelanguage`, `firebasevertexai`, `aiplatform` or any other host). The SDK turns the image into an `ImageBitmap` through a `data:` URL, which does not leave the browser. This records page-level requests only, not Chrome's own background traffic.

## Notes for other tracks

- In SDK 13.4.0 an `ONLY_ON_DEVICE` model silently calls the cloud when the SDK attaches no Chrome adapter (no `window.LanguageModel`, or the SDK's Node build). `onDeviceModel()` in `src/lib/ai/onDevice.ts` refuses to build a model in that case; always go through it.
- Playwright's default Chromium switches disable component updates, background networking and optimization hints, which can block the model download; the probe script starts Chrome itself and attaches over CDP.
- The local JSON schema goes in `onDeviceParams.promptOptions.responseConstraint`; `generationConfig.responseSchema` is not passed to the local model.
