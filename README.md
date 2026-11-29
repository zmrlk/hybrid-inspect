# RedactBay

RedactBay helps a field technician turn a private service photo into a documented next step. Gemini Nano checks the photo on the device through Firebase AI Logic. The technician masks personal details and approves a version for the service network. The decision model can propose a catalogue action. Code checks its eligibility and citations, and matching manufacturer STOP rules take priority.

All brands, devices, people, phone numbers and documents in this repository are fictional demo data. <!-- public/demo/README.md:5 · public/demo/heat-pump/pack.json -->

## Try the demo

Demo: **https://redactbay.web.app** The on-device path needs desktop Chrome with Gemini Nano.

**Judge start.** The start page opens either side of the product and lists three demo cases, one per device family (heat pump, espresso machine, industrial pump). Each case opens its decision screen. <!-- src/screens/start/Start.svelte:125-126 · src/screens/start/Start.svelte:90-103,140-151 · src/data/memory/seed/prototype.ts:3-5 -->

| Entry on the start page | What it opens |
|---|---|
| **Technician · Phone 390** | The technician app: Today, Capture, Check, Mask, What leaves, Decision, Close visit. <!-- src/screens/start/Start.svelte:125 --> |
| **Service Network · 1440** | The network app: Cases & claims queue, case, warranty claim, library, parts. <!-- src/screens/start/Start.svelte:126 --> |
| **Open side-by-side demo** | A private sandbox (below) with both sides seeded and the network queue open. <!-- src/screens/start/Start.svelte:60-63 --> |

**Sandbox.** **Open side-by-side demo** signs in anonymously and seeds a separate demo session in Firestore that expires after 7 days. The owner can pair a second device with a join code valid for 10 minutes (phone as technician, laptop as network) and use **Reset demo** to start over with fresh data. Firestore rules only allow members of a live session to read or write it. <!-- src/data/demo-session/seed.ts:94-106 · src/data/demo-session/join.ts:33-38 · src/screens/start/Start.svelte:123,135 · firestore.rules:44-47 -->

**On-device model.** Desktop Chrome needs `chrome://flags/#prompt-api-multimodal-input` and `chrome://flags/#prompt-api` set to Enabled, then a restart (older Chrome: `#prompt-api-for-gemini-nano-multimodal-input`). Without Gemini Nano, the Check screen switches to manual mode: the technician fills in the card by hand, masks the photo, confirms that the masks cover all personal data, and **What leaves** shows "Checked without on-device model · confirmed by you" before the case goes to the cloud decision. <!-- src/screens/tech/check/PhotoCheck.svelte:197-198,235 · src/screens/tech/approve/preview.ts:44-73 · src/screens/tech/approve/Screen.svelte:359 · tests/e2e/integration/hosted.spec.ts:294 -->

**Without a cloud model call.** Add `?demo=fixture` to the URL: the decision comes from a stand-in that calls no model and reads no documents, passes the same catalogue, citation and STOP checks and is labelled **Demo fixture**. Approving the case still saves it to the demo session. <!-- src/screens/tech/approve/session.ts:23,29-45 · src/screens/tech/approve/decision.ts:34-58,76-79 -->

### Try the washer case

Follow the [operator script](tests/e2e/integration/golden-case/ACCEPTANCE.md#film-and-operator-script) with two browsers.

1. On the network desk open **Open side-by-side demo**. Return to the start screen in that sandbox, choose **Pair second device**, and join from the technician browser with the code. For the deterministic rehearsal, keep the technician’s `sandbox` parameter and add `&demo=fixture` before the URL fragment. For live inference, pair a fresh sandbox and omit `demo=fixture`.
2. On **Today**, add Ari Sample using **Use demo address**. Save a new WV-7 job for E21 with water left in the drum and add the €45 call-out fee. On the desk, create a work order for **WV7-25-04417**, enter the fictional site and fault, assign Sam Rivera and note the order number beside **Visit 1 · Planned**.
3. On Ari’s job choose **Take photo**, use the [E21 sample](public/demo/washer/images/wv-01.png) and enter the fault note. Review the card, or fill in the model, serial and symptom manually. Mask the left grid cell containing the phone number, check the export, select the assigned visit by its order number and approve. The fixture shows FA-201 and page 14 with a **Demo fixture** label. On a live run, inspect the actual source and decision.
4. At the desk open **Cases & claims → All**, find the washer by serial and send a reply. On Sam’s device open **Messages**, then return to Ari’s job on **Today**. Choose **Take payment → Card → Mark paid** and open **Customer history** to see **Paid · Card · €45.00**.

## Hybrid architecture

```mermaid
flowchart LR
    R["Technician device<br/>raw photo · note · device log"] --> N["Gemini Nano · ONLY_ON_DEVICE<br/>photo check · personal data · draft card"]
    N --> G["Privacy gate in the browser<br/>mask → JPEG export → on-device re-check<br/>allow-list → What leaves → approve"]
    G -->|"approved export only"| C["Cloud Gemini<br/>manufacturer PDFs · catalogue · parts stock tool"]
    C --> K["Code checks<br/>catalogue action · quote on page · STOP rules"]
    K --> D["Decision at the device<br/>fix on site · warranty claim · collect evidence · escalate · STOP"]
    G -->|"shared case"| S["Service network<br/>queue · case · warranty claim"]
```

### On the device

| Step | What runs | Code |
|---|---|---|
| Photo and note check | Gemini Nano through Firebase AI Logic in `InferenceMode.ONLY_ON_DEVICE`; the JSON shape goes in `responseConstraint`. The guard refuses to build the model when Chrome has no `LanguageModel` API, and rejects any answer whose `inferenceSource` is not on-device. | <!-- src/lib/ai/onDevice.ts:42-56 · src/lib/ai/onDevice.ts:61-67 --> `src/lib/ai/onDevice.ts` |
| Review result | Photo quality, personal-data findings with a 3×3 grid cell, nameplate read (model and serial), draft card. | <!-- src/screens/tech/check/review.ts:42-60 · src/lib/ai/local.ts:233-241 --> `src/screens/tech/check/review.ts` |
| Voice note | Speech-to-text forced to run locally, then code rules and Gemini Nano clean the note; no audio or raw note goes to the network. | <!-- src/ai/note-cleanup/clean.ts:5-10 --> `src/ai/note-cleanup/clean.ts` |
| Device log (laptop) | An RB-HP-1 export read over Web Serial or from a file. Code rules drop every `config` value (Wi-Fi name and password, coordinates) and cut phones, e-mails and entry codes; Gemini Nano keeps only verbatim technical fragments of notes. Without the local model a note is withheld. | <!-- src/device/serial/index.ts:2,13 · src/device/sanitize/sanitize.ts:1-12 --> `src/device/sanitize/sanitize.ts` |
| Masking | Rectangles are painted into new JPEG bytes without the source EXIF or GPS metadata. Only blobs produced by the mask function are accepted for approval. | <!-- src/lib/redaction/mask.ts:6,25-29 · src/lib/privacy/payload.ts:20-30 · src/lib/privacy/payload.ts:105-113 --> `src/lib/privacy/payload.ts` |
| Re-check and approval | The masked export is checked again on the device; the cloud gate stays closed until it passes. The shared case is built from an allow-list of six card fields plus the masked JPEG, its SHA-256 and a version hash, and, only when the technician ticks **Share site address**, the site address and site contact; any change to card, photo, masks or site needs a new approval. The 0 B figure applies to the on-device checks; approval uploads the shared case. | <!-- src/screens/tech/approve/preview.ts:57-65 · src/lib/privacy/payload.ts:5 · src/screens/tech/approve/preview.ts:84-120 · src/screens/tech/approve/Screen.svelte:78,372-373 · src/screens/tech/approve/session.ts:29-45 · src/lib/privacy/payload.ts:130-135 --> `src/screens/tech/approve/preview.ts` |

### In the cloud

| Step | What runs | Code |
|---|---|---|
| Decision | **Approve & get decision** sends the approved card and masked image, and nothing else from the draft; the site address and contact stay in the shared case and are not sent to the model. When the shared version already has a stored decision, that decision is returned without a new call. When the call or storing its result fails, the case stays without a decision and the next attempt calls the model again. | <!-- src/screens/tech/approve/decision.ts:66-87 · src/ai/decision/decide.ts:306-309 --> `src/screens/tech/approve/decision.ts` |
| Model | Firebase AI Logic in `InferenceMode.PREFER_IN_CLOUD`, JSON schema, the manufacturer PDFs and the masked image inline, and a `checkPartStock` function; when an action in the catalogue lists parts, the first round forces that call. An answer whose `inferenceSource` is not `in_cloud` is discarded. | <!-- src/ai/decision/decide.ts:665-677 · src/ai/decision/decide.ts:295-329 · src/ai/decision/decide.ts:318-323 · src/ai/decision/decide.ts:126-130 --> `src/ai/decision/decide.ts` |
| What the model may choose | A decision kind, an action id from the network's approved catalogue and citations. Steps, safety notes and parts come from data, never from the model. | <!-- src/ai/decision/decide.ts:1-7 · src/ai/decision/decide.ts:132-139 · src/ai/decision/decide.ts:392-407 --> |
| Checks in code | Each quote is searched for in the cited PDF: when it is on another page, the page number is corrected to the page where it is; when the page text is not available, only a quote the network already verified is kept. A warranty position (`COVERED`, `NOT_COVERED` or `INSUFFICIENT_EVIDENCE`) needs a quote copied verbatim from the pack documentation, with its page, shown to the technician to judge: code checks that the quote has at least 20 characters and is in the page text, on a page with the whole word warranty, warranties, guarantee, guaranteed or coverage, and does not judge what it means; a document without page text does not count, even with a quote the network verified. A malformed or unconfirmed quote, or a warranty position without a confirmed clause, rejects the entire answer. An accepted correction replaces the first answer in full. Two rejected answers yield `NEEDS_REVIEW` with the reason "No citation". Code writes every decision summary. A model-proposed claim requires COVERED with a verified clause. An approved STOP rule can independently direct a claim. A malformed decision or ineligible repair action gets one correction. If the connection drops during a cloud correction, the on-device model supplies the remaining answer. A second invalid answer escalates for review. Displayed quotes preserve the source text. STOP is evaluated first, before inference, from the approved symptom, severity, available error codes and versioned device pack. Symptom phrases match from the start of a word. Reopening a case combines current matches with previously recorded rule IDs that still exist in that device pack version, so an unavailable fault code cannot erase a stop. The instruction, decision kind and citations always come from the pack. A matching rule supplies the exact instruction and bypasses the model. Only a matched rule’s own source can be cited, linked when its quote identifies one verified document on the stated page. Action, model and warranty citations are omitted online and offline. A proposed stop without a matching rule goes to network review. The technician's qualifications are checked; STOP rules from data replace the steps. | <!-- src/ai/decision/decide.ts:244,291,466,558,595 · src/ai/decision/stopView.ts:24 · src/rules/stop.ts:83 · src/screens/tech/approve/decision.ts:63 --> |
| No connection | Gemini Nano picks from the saved catalogue only, without documents; the decision says "Offline — confirm when connected". | <!-- src/ai/decision/decide.ts:25 · src/ai/decision/decide.ts:354-364 · src/ai/decision/decide.ts:634-635 --> |
| Network side | Queue triage and reply drafts use `PREFER_ON_DEVICE` with the SDK source shown; the warranty claim check reads the warranty PDF in `ONLY_IN_CLOUD`. All inputs are approved shared data. | <!-- src/ai/queue-triage/triage.ts:121-146 · src/ai/reply-draft/reply.ts:198-202 · src/ai/claim-check/check.ts:138-159 --> |

### What leaves the device and why

| Stays on the device | Leaves, after approval |
|---|---|
| Raw photo, its EXIF/GPS metadata, the raw note, voice audio, the raw device log, the private case draft | Six card fields (equipment, serial number, symptom, work done, next step, severity), the masked JPEG, its SHA-256, the version hash, mask count and approval time; the site address and site contact only when the technician ticks **Share site address** |

<!-- src/lib/privacy/payload.ts:5 · src/screens/tech/approve/preview.ts:84-120 · src/screens/tech/approve/Screen.svelte:303-307,372-373 · src/screens/tech/approve/session.ts:29-45 -->

**Optional address lookup.** After **Use my location** and browser permission, the browser sends coordinates rounded to four decimal places to OpenStreetMap’s Nominatim reverse-geocoding service. It returns a suggested street address. This request can happen before any case export. Coordinates are discarded. Manual entry and **Use demo address** skip the request. The private customer directory and payment history stay on the technician’s device. Sharing site fields with the service network is a separate choice at approval. <!-- src/screens/tech/customers/location.ts:46 · src/screens/tech/customers/AddCustomer.svelte:15 · src/screens/tech/job/jobs.ts:69 -->

The network needs an identified device and a description of the fault to decide; it does not need a customer's face, badge or Wi-Fi password. The **What leaves** screen shows both columns before approval. <!-- src/screens/tech/approve/Screen.svelte:303-307 -->

Every AI result carries a source badge whose text comes only from the SDK `inferenceSource` (or **Manual** / **Demo fixture**). The photo check and the decision screen add the measured time and the bytes sent; the other badges (queue triage, reply draft, mask re-check, close summary, library) show the source only. For a cloud decision the bytes are the size of the JSON request built for the SDK, counted before it is sent, not a network capture. <!-- src/ui/Badge.svelte:1-8 · src/lib/contracts.ts:23-26 · src/screens/tech/check/PhotoCheck.svelte:137,181 · src/screens/tech/decision/Decision.svelte:30-31 · src/ai/decision/decide.ts:144,326 · src/screens/network/queue/Screen.svelte:147 · src/screens/tech/mask/CaseMasks.svelte:141 -->

### Measured

| Run | Result |
|---|---|
| Cloud decision on https://redactbay.web.app, heat-pump path without Gemini Nano, action FA-104 | 3.1 s, 61 KB request, as shown on the badge |
| Cloud decision on https://redactbay.web.app, new visit photo case-05 with an unreadable nameplate (collect evidence) | 2.1 s, 114 KB request, as shown on the badge |
| On-device photo check with Gemini Nano (Check screen, Chrome 158, 390 px wide) | 15.4 s and 18.8 s warm, 36.4 s cold start; 0 B sent from the device |

The cloud times come from one automated run of `tests/e2e/integration/hosted.spec.ts` against the live model on 28 November 2026; the request size is counted before the SDK sends it (see above). The Gemini Nano times were measured on one machine for MOJE-540 (PR #171); `docs/evidence/nano-flow.md` is an earlier run on an older build with different timings.

### Firebase products

| Product | Use | Code |
|---|---|---|
| Firebase AI Logic | `ONLY_ON_DEVICE` (Gemini Nano), `PREFER_ON_DEVICE`, `PREFER_IN_CLOUD`, `ONLY_IN_CLOUD`, function calling, PDF input | <!-- src/lib/ai/onDevice.ts:47 · src/ai/queue-triage/triage.ts:141 · src/ai/decision/decide.ts:670 · src/ai/claim-check/check.ts:159 --> |
| App Check | reCAPTCHA Enterprise, started on the first cloud call (`startAppCheck`), so screens that stay on the device never load the reCAPTCHA script; the debug token only in local dev on `localhost` and dropped from production builds | <!-- src/lib/firebase/app.ts:33-37 · src/lib/firebase/app.ts:45-64 · src/lib/firebase/app.ts:66-72 · src/lib/firebase/auth.ts:13 · src/lib/firebase/remote-config.ts:15 --> |
| Authentication | Anonymous sign-in before cloud calls, when `VITE_ENABLE_ANON_AUTH=true` | <!-- src/lib/firebase/auth.ts:4-17 · package.json:15 --> |
| Cloud Firestore | Demo sessions, shared cases, catalogue, library, parts stock; access by membership and permission. Approving a case and deciding a claim are accepted only with their audit event written in the same batch | <!-- firestore.rules:39-61 · firestore.rules:82-90 · firestore.rules:327 · firestore.rules:382 · src/screens/tech/approve/decision.ts:23-28 --> |
| Remote Config | Cloud model name and a kill switch for sending approved cases to the cloud | <!-- remoteconfig.template.json:2-12 · src/lib/firebase/remote-config.ts:7-25 · src/ai/decision/decide.ts:681-686 --> |
| Hosting | Single-page app from `dist` | <!-- firebase.json:6-21 --> |

## Build and test locally

Node 24 (as in CI). <!-- .github/workflows/ci.yml:13-15 -->

```sh
npm ci
cp .env.example .env.local   # Firebase web config, reCAPTCHA Enterprise site key, VITE_ENABLE_ANON_AUTH
npm run dev                  # Vite dev server
```

Without `VITE_FIREBASE_*` values the app runs on a placeholder config: on-device features work, cloud calls fail with a clear error. <!-- src/lib/firebase/app.ts:4-26 · src/lib/firebase/app.ts:66-72 -->

| Command | What it does |
|---|---|
| `npm run check` | Svelte and TypeScript type check |
| `npm run test:unit` | Vitest unit tests |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run test:rules` | Firestore rules tests on the emulator (needs Java and the Firebase CLI) |
| `npm run build` | Production build into `dist` |
| `npm run preview` | Serve the production build |
| `npm run deploy` | Build with anonymous sign-in and deploy to Hosting |

<!-- package.json:7-17 -->

## License

Apache License 2.0, see [LICENSE](LICENSE). The bundled font under `public/fonts/allo/` is under the SIL Open Font License 1.1 ([LICENSES/OFL-1.1.txt](LICENSES/OFL-1.1.txt)). <!-- package.json:6 · REUSE.toml:3-7 -->
