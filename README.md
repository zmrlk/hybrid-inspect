# Hybrid Inspect

A pump technician needs a clear picture of a leaking seal. The service manager needs the serial number, the warranty clause and a replacement part. An employee badge can turn up in the same frame. Hybrid Inspect is a privacy-first intake app designed to turn a photo and a short note into a service card on a Chrome laptop. The technician decides what to share before the manager gets a warranty recommendation. [Intake and warranty contract](src/lib/contracts.ts#L38)

## Who it is for

A small industrial pump service team. The technician checks the photo and corrects the card at the pump. The service manager can use the cited warranty page and parts stock to decide what to do next. The contest scenarios use a fictional manufacturer, **Halvorn Industrial Pumps**.

## How it works

**Pre-freeze draft.** In this checkout, **Review sample photo** returns a synthetic fixture with its origin and elapsed time. The diagram and judging scenarios describe the intended integrated flow. [Current screen](src/App.svelte#L13) · [Fixture result](src/lib/gateway/fixture.ts#L79)

```mermaid
flowchart TD
    A[Pump photo + short note] --> B[Gemini Nano in Chrome]
    B -->|PERSONAL_DATA| C[Technician masks the image]
    C -->|Recheck exported pixels| B
    B -->|CLEAN| D[Review card and exact payload]
    D -->|Technician approves| E[Cloud Gemini checks warranty PDF]
    E -->|Function call| F[Firestore parts and stock]
```

| Stays on the device | Goes to the cloud (only after approval) | Never leaves the device |
|---|---|---|
| During local review, the input photo, short note, privacy findings and editable card. | For the warranty request, the approved card, exported image, image SHA-256, payload version and approval timestamp. | On this local-to-warranty path, the original photo file and its EXIF/GPS metadata. |

The separate **cloud photo review** option sends the photo and note when the technician explicitly consents. That consent applies to photo review only. The warranty request still requires approval of the final payload. [Local review, consent and warranty methods](src/lib/contracts.ts#L42) · [Approved payload fields](src/lib/contracts.ts#L27)

1. **Check the photo.** Gemini Nano reviews the photo and note in one turn. The JSON contains a photo check (`OK`, `BLURRY`, `SUBJECT_NOT_VISIBLE` or `NAMEPLATE_UNREADABLE`), a privacy result (`CLEAN` or `PERSONAL_DATA`) and a draft card. A finding in the frame has a 3×3 grid hint. The card records equipment, serial number, symptom, work done, next step and severity. [Review schema](src/lib/contracts.ts#L6) · [JSON validator](src/lib/contracts.validate.ts#L87)
2. **Mask and approve.** A personal-data finding locks the warranty request. The technician draws rectangles over the sensitive areas. Export repaints those pixels and drops EXIF/GPS, then Gemini Nano checks the exported image again. The app builds the request from an allow-list. **What will be sent** shows the exact payload for approval. Any change to that payload invalidates approval. [Image rectangles and approved payload contract](src/lib/contracts.ts#L26) <!-- MOJE-123: add path:line -->
3. **Check the recommendation.** Cloud Gemini reads a four-page synthetic warranty PDF. **Why this recommendation?** shows the page and a supporting quote when there is evidence. The possible verdicts are `COVERED`, `NOT_COVERED`, `NEEDS_REVIEW` and `INSUFFICIENT_EVIDENCE`. Function calling looks up parts and stock levels in Firestore. [Verdict and parts schema](src/lib/contracts.ts#L29)
4. **Read the source badge.** For model runs, the SDK response’s `inferenceSource` determines **On device** or **Cloud**. Manual entries show **Manual**, and synthetic results show **Demo fixture**. The intended result view pairs each badge with elapsed time in ms and bytes sent. [Run contract](src/lib/contracts.ts#L23) · [Fixture timing and origin](src/lib/gateway/fixture.ts#L79) <!-- MOJE-123: add path:line -->

## Firebase products used

The checkout initializes Firebase with `initializeApp`. The table identifies the integration points for the contest build. A contract or configuration field documents intent. “Pending” marks a call site or configuration still to be added. [src/lib/firebase/app.ts:25](src/lib/firebase/app.ts#L25)

| Product | API or mode | Repository evidence |
|---|---|---|
| Firebase AI Logic · local | `InferenceMode.ONLY_ON_DEVICE`, `initializeDeviceModel()`, `onDeviceParams.responseConstraint` for one JSON review | Contract [src/lib/contracts.ts:40](src/lib/contracts.ts#L40) · SDK call pending <!-- MOJE-123: add path:line --> |
| Firebase AI Logic · cloud | `InferenceMode.ONLY_IN_CLOUD`, PDF input and function calling | Contract [src/lib/contracts.ts:46](src/lib/contracts.ts#L46) · SDK call pending <!-- MOJE-123: add path:line --> |
| Firebase App Check | `initializeAppCheck()` with `ReCaptchaEnterpriseProvider` (reCAPTCHA Enterprise) | Site key [.env.example:5](.env.example#L5) · initialization pending <!-- MOJE-123: add path:line --> |
| Cloud Firestore | `getFirestore()` for the parts catalogue and stock lookup | Returned fields [src/lib/contracts.ts:31](src/lib/contracts.ts#L31) · catalogue query pending <!-- MOJE-123: add path:line --> |
| Firebase Remote Config | `getRemoteConfig()` | Integration pending <!-- MOJE-123: add path:line --> |
| Firebase Hosting | `hosting` configuration for the web app | Hosting configuration pending <!-- MOJE-123: add path:line --> |
| Firebase Authentication · Anonymous Auth | `signInAnonymously()` | Sign-in pending <!-- MOJE-123: add path:line --> |

Firebase documents the model download, inference modes, source field and JSON constraint. [Device model initialization](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) · [Inference configuration](https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options) · [Structured output](https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output)

## Run locally

Use Node 24. From the repository root, install dependencies and create the local configuration file.

```sh
npm ci
cp .env.example .env.local
```

For the cloud integration, fill in the Firebase project values and reCAPTCHA Enterprise site key in `.env.local`. Start the development server and open the local URL it prints. [Environment template](.env.example#L1) · [Cloud configuration check](src/lib/firebase/app.ts#L27) · [Dev command](package.json#L8)

```sh
npm run dev
```

## Judge mode

**In this checkout**, select **Review sample photo**. The screen prints JSON with `origin: "demo_fixture"`. The fixture ignores the image pixels. [Screen](src/App.svelte#L4) · [Smoke test](tests/e2e/smoke.spec.ts#L3)

**For the integrated demo**, enable `chrome://flags/#prompt-api-multimodal-input` in desktop Chrome (Chrome 158; older versions name it `#prompt-api-for-gemini-nano-multimodal-input`) and relaunch. Open the app and use the in-app download button to initialize Gemini Nano. Without the flag or local model, choose a manual card or explicitly consent to cloud photo review. The consent screen must say that the photo leaves the device. [Download and consent contract](src/lib/contracts.ts#L37) <!-- MOJE-123: add path:line -->

Use these expected outcomes for the Halvorn Industrial Pumps demo. The pump cases in `cases.json` are pending in this checkout. <!-- MOJE-123: add path:line -->

| Case | What to look for |
|---|---|
| case-07 | The employee badge contains a fictional name and phone number. Mask both, recheck the export and inspect the payload before approving it. |
| case-03 | A leaking seal on a 2026 unit. Expected verdict **COVERED**, clause 1.1, page 1. |
| case-10 | A scorched impeller. Expected verdict **NOT_COVERED**, clause 3.3, page 3. |
| case-04 | A blurry photo. Check the quality result before relying on the card. |
| case-05 | Glare obscures the serial number. Check whether it can be read before approving the card. |

## Privacy and limits

The technician draws the masks. A 3×3 hint indicates where to look, and the on-device recheck is an aid. Gemini Nano can miss a name, face or phone number. Inspect the whole exported image and read the card text even after a `CLEAN` result. Blur and glare can also hide evidence needed for a warranty decision. [Finding types and grid](src/lib/contracts.ts#L8) · [Missing-evidence field](src/lib/contracts.ts#L33)

## License

Apache-2.0. [License text](LICENSE#L1)

## Built during the contest

Hybrid Inspect began in a new repository for #BuildHybridAI 2026. The first commit was on **2026-11-27**. [Initial commit](https://github.com/zmrlk/hybrid-inspect/commit/373c4ba5c5c52237536567cf39e76a50d01e42cc)
