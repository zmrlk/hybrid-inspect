## Inspiration

A photo of a leaking pump seal can also capture the name and phone number on a technician’s badge. The service manager needs to know whether the seal is covered and whether a replacement is in stock. Hybrid Inspect starts with what the technician can check on a Chrome laptop before sharing anything.

## What it does

The intended workflow starts with one photo and a short note. In one turn, Gemini Nano returns JSON with a photo-quality check, a privacy result and a draft service card. If it finds personal data, a 3×3 grid hint tells the technician where to look. The card records equipment, serial number, symptom, work done, next step and severity. [Review contract](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/contracts.ts#L6)

On the default path, the raw photo stays in the browser. A personal-data finding locks the warranty request. The technician draws rectangles, the export repaints the pixels and strips EXIF/GPS, and Gemini Nano checks the export again. **What will be sent** shows the exact allow-listed payload. An edit cancels approval. Without the local model, the technician can fill out a card manually or consent separately to cloud photo review. With that consent, the photo leaves the device. [Payload and consent contracts](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/contracts.ts#L26) · [Privacy workflow](https://github.com/zmrlk/hybrid-inspect#how-it-works)

Cloud Gemini reads a four-page warranty PDF. **Why this recommendation?** pairs a verdict with a page and quote when the document supports it. Function calling retrieves parts and stock levels from a Firestore catalogue. In the fictional Halvorn Industrial Pumps demo, a leaking seal on a 2026 unit is **COVERED** under clause 1.1, page 1. A scorched impeller is **NOT_COVERED** under clause 3.3, page 3. The other outcomes are **NEEDS_REVIEW** and **INSUFFICIENT_EVIDENCE**. [Verdict contract](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/contracts.ts#L29) · [Expected demo cases](https://github.com/zmrlk/hybrid-inspect#judge-mode)

## How we built it

The Firebase AI Logic design uses `ONLY_ON_DEVICE` for Gemini Nano in Chrome and `ONLY_IN_CLOUD` for warranty review. The in-app download button calls `initializeDeviceModel()`. On device, `responseConstraint` specifies the JSON shape. The application validator checks the returned fields. [Gateway contract](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/contracts.ts#L38) · [Validator](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/contracts.validate.ts#L87)

The design pairs each result with elapsed time in ms and bytes sent. The SDK’s `inferenceSource` supplies **On device** or **Cloud** for model results. Manual entries and fixtures have their own labels, **Manual** and **Demo fixture**. Firebase integrations planned alongside AI Logic include App Check with reCAPTCHA Enterprise, Anonymous Auth, Firestore, Remote Config and Hosting. [Source contract](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/contracts.ts#L23) · [Integration status and API references](https://github.com/zmrlk/hybrid-inspect#firebase-products-used)

## Challenges

A badge and a legible nameplate can occupy the same frame. A grid hint helps a technician find the badge, but the technician still has to inspect the export for digits left outside the rectangle. The card text also needs review. [Finding and mask types](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/contracts.ts#L12)

## Accomplishments

The pre-freeze build includes a runnable fixture and JSON validators. The fixture reports its origin and elapsed time. Tests cover a badge, a blurry photo, invalid status values and unexpected fields. Judges can try **Review sample photo** in this checkout while live inference is being integrated. [Fixture output](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/gateway/fixture.ts#L79) · [Fixture tests](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/tests/unit/fixture.test.ts#L9) · [Validator tests](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/tests/unit/contracts.test.ts#L23) · [Sample screen](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/App.svelte#L25)

## What we learned

A readable nameplate can still be unsafe to share. The badge fixture captures both facts in one result, with `photoCheck: OK` and `privacy: PERSONAL_DATA`. [Badge fixture](https://github.com/zmrlk/hybrid-inspect/blob/22445a1aa26c64e051d7fa9be8b59fd9b353dcc4/src/lib/gateway/fixture.ts#L21)

## What's next

After Sunday’s feature freeze, verify the badge redaction, check both pump verdicts against their PDF pages, and confirm what a judge sees with and without the Chrome flag. [Judge walkthrough](https://github.com/zmrlk/hybrid-inspect#judge-mode)
