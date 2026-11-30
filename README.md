# RedactBay

RedactBay connects a field technician with a manufacturer's service network. The technician photographs a device, its nameplate or its fault. Gemini Nano reads the photo on the technician's own device through Firebase AI Logic (`ONLY_ON_DEVICE`). The technician gets one next step with a quote from the manufacturer's manual, or a STOP. The service network gets an approved, masked case and replies from the same approved catalogue. The raw photo and the customer's details never leave the device.

All brands, devices, people, phone numbers and documents in this repository are fictional demo data (the washer brand Velqorvex, the network Aurel, the customer Ari Sample). <!-- public/demo/README.md:5 · public/demo/washer/pack.json:1-20 -->

Built for #BuildHybridAI 2026, category Web (Chrome). Licensed under Apache-2.0.

## Try the washer visit

Demo: **https://redactbay.web.app** · Desktop Chrome. Gemini Nano is optional (see [Chrome with Gemini Nano](#chrome-with-gemini-nano)).

Quickest: **Try the demo** on the start page opens a private sandbox on the technician's **Customers** screen with the washer case and the labelled demo decision (`demo=fixture`). The start page then switches the same sandbox between **Technician** and **Service Network**. For two devices, choose **Open side-by-side demo** in the first window (network desk), return to its start screen, choose **Pair second device** and join from the second window with the code (technician). <!-- src/screens/start/Start.svelte:54-60,63-66,110-114 · src/screens/start/jury.ts:3 · src/data/demo-session/join.ts:33-38 -->

| # | Step | Where in the app | What happens | Code |
|---|---|---|---|---|
| 1 | Add the customer | **Customers → Add customer**, **Use demo address** | Name and a fictional address are saved in the technician's local customer file. **Use my location** is optional and asks first. | <!-- src/screens/tech/customers/AddCustomer.svelte:15-31 · src/screens/tech/customers/location.ts:58 --> `src/screens/tech/customers/AddCustomer.svelte` |
| 2 | Add the washer | **Add device → Add nameplate photo** with [`wv-01.png`](public/demo/washer/images/wv-01.png) | Gemini Nano reads manufacturer, model and serial on the device; the model is matched to a verified pack. A serial outside the model's pattern is flagged. Without Nano, choose **WV-7** and type `WV7-25-04417`. | <!-- src/screens/tech/customers/DeviceForm.svelte:33-49 · src/lib/ai/prompts/nameplate.ts:88-98 --> `src/screens/tech/customers/DeviceForm.svelte` |
| 3 | Photograph the fault | **Capture → Choose customer device**, the same photo | Gemini Nano checks quality, finds the phone number in a 3×3 grid and drafts the card. Without Nano: **Fill card manually**, symptom `E21`. | <!-- src/screens/tech/capture/ChooseDevice.svelte:37 · src/screens/tech/check/PhotoCheck.svelte:117,157 --> `src/screens/tech/check/PhotoCheck.svelte` |
| 4 | Next step or STOP | Check → fault card | E21 maps to **Empty the drum and clean the drain filter** with a quote from page 14. Without a code, Nano picks one action from the approved list. A STOP rule (try [`wv-03.png`](public/demo/washer/images/wv-03.png): E51, tingle, water near the socket) replaces every action. | <!-- src/screens/tech/check/Identify.svelte:23-35,48-65,151-152 · src/ai/identify/fault.ts:103-110 · public/demo/washer/pack.json:88,362 --> `src/screens/tech/check/Identify.svelte` |
| 5 | Send to the network | **Review what leaves → Choose grid area → left → Check masked export → Continue to approval → Approve & send to network** | The mask is painted into a new JPEG and checked again. Only the card fields (at most six) and the masked photo leave; the customer's name, address and phone stay. The network sees how many fields are filled, e.g. a 4-field card. | <!-- src/screens/tech/approve/ownCase.ts:45-76 · src/lib/privacy/payload.ts:8 · src/lib/redaction/mask.ts:25 --> `src/screens/tech/approve/ownCase.ts` |
| 6 | The network replies | Desk: queue → the WV-7 case → **Send reply →** | Replies are rebuilt from the current catalogue, each with manual title, page and quote. A matching STOP rule leaves STOP as the only reply. | <!-- src/screens/network/case/catalogReplies.ts:20-77 · src/screens/network/case/CatalogReply.svelte:12-50 --> `src/screens/network/case/catalogReplies.ts` |
| 7 | The technician reads it | **Messages**, the job's **Network case** | *On-site repair · Empty the drum and clean the drain filter* with the WV-7 manual, page 14 and the quote. | <!-- src/screens/tech/job/JobDetail.svelte:25,116-120 --> `src/screens/tech/messages/` |

The whole path is one Playwright test: `tests/e2e/screens/tech/customers/device.spec.ts`.

**Your own appliance.** The demo ships manufacturer packs for fictional brands only (Tavmelby, Brevaro, Halvorn, Velqorvex). **Add device** lists only those models. For any other appliance, choose **New job for this customer** and type the device and fault, then take the photo as above. Check says that no manufacturer pack exists for the model, so no catalogue repair is offered; after **Approve & send to network** the decision screen says the network reviews the case, and the network can only **Escalate** or **Collect evidence**. No repair is shown without a quote from a verified manual. A network adds a new device by publishing a pack: its manual in the library, approved catalogue actions with page quotes and STOP rules (see `public/demo/washer/pack.json`). <!-- src/screens/tech/check/Identify.svelte · src/screens/tech/decision/Screen.svelte · src/screens/network/case/catalogReplies.ts -->

**Sandbox.** **Open side-by-side demo** signs in anonymously and seeds a separate demo session in Firestore that expires after 7 days. The join code is valid for 10 minutes; **Reset demo** starts over. Firestore rules only allow members of a live session to read or write it. <!-- src/data/demo-session/seed.ts:94-106 · src/data/demo-session/join.ts:33-38 · firestore.rules:44-47 -->

## Run it locally

Node 24 (as in CI). <!-- .github/workflows/ci.yml:13-15 -->

```sh
npm ci
cp .env.example .env.local   # Firebase web config, reCAPTCHA Enterprise site key, VITE_ENABLE_ANON_AUTH
npm run dev                  # Vite dev server
```

Without `VITE_FIREBASE_*` values the app runs on a placeholder config: everything on the device works, cloud calls fail with a clear error. <!-- src/lib/firebase/app.ts:4-26 · src/lib/firebase/app.ts:66-72 -->

## Chrome with Gemini Nano

1. Desktop Chrome (Gemini Nano is not available in Chrome on phones).
2. Set `chrome://flags/#prompt-api` and `chrome://flags/#prompt-api-multimodal-input` to **Enabled** and restart Chrome. Older versions name the second flag `#prompt-api-for-gemini-nano-multimodal-input`.
3. Open `chrome://on-device-internals` and wait until the model is downloaded. Chrome removes it when free disk space runs low.
4. If the model still has to be prepared, RedactBay starts it from a tap on **Check**, because Chrome needs a user gesture for that.

### Without Gemini Nano

The same visit works by hand. Check switches to manual mode: the technician fills in the card, masks the photo and confirms that the masks cover all personal data. **What leaves** says "Checked without on-device model · confirmed by you". Every result made this way carries the badge **Manual**, never an AI badge. <!-- src/screens/tech/check/PhotoCheck.svelte:184-186 · src/screens/tech/approve/preview.ts:47-73 · src/screens/tech/approve/strings.ts:81 -->

### Without paid Gemini

The washer visit needs no paid Gemini tier. Reading the nameplate and the photo runs on Gemini Nano, free and local. Catalogue matching and STOP rules run in code. The network's reply is built from the catalogue. Optional cloud steps (**Ask the manual**, queue ranking, the visit-linked decision) use the Gemini Developer API through Firebase AI Logic on its free tier. `?demo=fixture` replaces the visit-linked cloud decision with a stand-in labelled **Demo fixture**. <!-- src/screens/tech/approve/ownCase.ts:58-75 · src/screens/tech/approve/session.ts:30-35 -->

## Where the AI runs, and why

| Mode | Used for | Why | Code |
|---|---|---|---|
| `ONLY_ON_DEVICE` | Nameplate read, photo check, personal-data finding, card draft, fault pick from the approved list, voice-note clean-up, masked-export re-check | The input is raw: a photo or note with other people's data. It must never reach a server, so the guard refuses to run without Chrome's `LanguageModel` API and rejects any answer whose `inferenceSource` is not on-device. | <!-- src/lib/ai/onDevice.ts:42-67 --> `src/lib/ai/onDevice.ts` |
| `ONLY_IN_CLOUD` | **Ask the manual** (URL context over one verified PDF), warranty claim check, queue ranking retry | Needs whole PDFs, URL context or tools that Nano does not have. The input is approved: a question that passed a local contact-data check, or a shared case. | <!-- src/ai/ask-manual/answer.ts:88-98,102-106 · src/ai/claim-check/check.ts:159 · src/ai/queue-triage/triage.ts:146 --> |
| `PREFER_ON_DEVICE` | Network queue ranking, reply drafts | Short text from approved cases; local when the desk's Chrome has Nano, cloud otherwise. The badge shows where it ran. | <!-- src/ai/queue-triage/triage.ts:141 · src/ai/reply-draft/reply.ts:223 --> |
| `PREFER_IN_CLOUD` | Decision for a case linked to a network visit | Reads the manufacturer PDFs and calls `checkPartStock`; without a connection, Nano picks from the saved catalogue and the result says "Offline — confirm when connected". | <!-- src/ai/decision/decide.ts:316,590 --> |

The model never writes repair instructions. It returns an action identifier from the approved catalogue; code checks the action, the device model, the quote on its page and the STOP rules, and takes steps, safety notes and parts from data. Every AI result shows a badge whose text comes only from the SDK's `inferenceSource`: **On device** or **Cloud**; otherwise **Manual** or **Demo fixture**. <!-- src/ui/Badge.svelte:4-5,29-30 · src/lib/i18n/en.ts:54-57 -->

### Back office on the device

Around the visit, Gemini Nano does the technician's paperwork through the same `onDeviceModel()` guard. Without Nano, each task falls back to a version computed by code and labelled **Manual** or **Demo fixture**. Every number in a summary or message must appear in the facts the model was given.

| Task | What happens | Code |
|---|---|---|
| Serial from a second photo | Nano reads the serial from another nameplate photo and fills it only where the case or the device card has none. A serial that does not fit the model is flagged. Without Nano, the bundled photo of the same fictional model fills it, labelled Demo fixture. | <!-- src/screens/tech/check/Identify.svelte:92-101 · src/ai/identify/serial.ts:26-30 · src/screens/tech/check/PhotoCheck.svelte:198 · src/screens/tech/customers/devices.ts:21,29 --> `src/screens/tech/check/Identify.svelte` |
| My jobs, today | Code builds the day plan from the technician's own jobs: waiting for the network, replied, unpaid, next visit due. Nano can summarise the day. | <!-- src/screens/tech/today/backoffice.ts:28 · src/screens/tech/today/BackOffice.svelte:40,65 · src/ai/backoffice/backoffice.ts:236 --> `src/screens/tech/today/BackOffice.svelte` |
| Visit report | After payment: device, serial, the network's catalogue action with its manual quote or STOP, items, payment and a signature line. Prints or saves as PDF with `window.print()`. Nano can write the customer summary; the prompt has no customer name, phone or address. | <!-- src/screens/tech/payment/Screen.svelte:71 · src/screens/tech/report/Screen.svelte:62,118 · src/screens/tech/report/report.ts:22 --> `src/screens/tech/report/` |
| Message to the customer | After payment, Nano drafts a short message in the screen language from facts computed by code. Nothing is sent: the technician copies it or opens their own SMS or e-mail app. | <!-- src/screens/tech/payment/Screen.svelte:74 · src/screens/tech/payment/CustomerMessage.svelte:35,44-50 · src/ai/backoffice/backoffice.ts:263 --> `src/screens/tech/payment/CustomerMessage.svelte` |

## Privacy: ActiveCaseDraft and SharedCase

| | `ActiveCaseDraft` | `SharedCase` |
|---|---|---|
| Lives | IndexedDB on the technician's device | Firestore, readable by the network |
| Holds | Raw photo, masks, note, local review and findings, card, link to the local customer and device | Up to six card fields (equipment, serial number, symptom, work done, next step, severity), the masked JPEG, its SHA-256, a version hash, approval time; site address and contact only when the technician ticks **Share site address** |
| Created | When the technician starts a capture | Only by **Approve & send to network** |

Any change to the card, photo or masks after approval revokes it. The customer's name, address and phone are checked against the card before sending and stay in the local customer file. <!-- src/domain/local.ts:12-28 · src/domain/records.ts:274 · src/lib/drafts/activeCaseDraft.ts:9,109 · src/lib/privacy/payload.ts:8,102,141,169 · src/screens/tech/approve/ownCase.ts:39-55 -->

**Optional address lookup.** After **Use my location** and browser permission, the browser sends coordinates rounded to four decimal places to OpenStreetMap's Nominatim service and gets a suggested street address. The coordinates are not stored. **Use demo address** and typing skip the request. <!-- src/screens/tech/customers/location.ts:4,7,58 -->

## App Check

App Check with reCAPTCHA Enterprise protects every Firebase AI Logic cloud call. It starts on the first cloud call, so screens that stay on the device never load the reCAPTCHA script. The debug token is read only in development on `localhost` and is dropped from production builds. <!-- src/lib/firebase/app.ts:33-37,45-64,66-72 -->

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
| Re-check and approval | The masked export is checked again on the device; the cloud gate stays closed until it passes. The shared case is built from an allow-list of six card fields (empty ones stay empty) plus the masked JPEG, its SHA-256 and a version hash, and, only when the technician ticks **Share site address**, the site address and site contact; any change to card, photo, masks or site needs a new approval. The 0 B figure applies to the on-device checks; approval uploads the shared case. | <!-- src/screens/tech/approve/preview.ts:73-80 · src/lib/privacy/payload.ts:5 · src/screens/tech/approve/preview.ts:98-120 · src/screens/tech/approve/Screen.svelte:76-81,426 · src/screens/tech/approve/session.ts:30-65 · src/lib/privacy/payload.ts:130-135 --> `src/screens/tech/approve/preview.ts` |

### In the cloud

| Step | What runs | Code |
|---|---|---|
| Decision | **Approve & get decision** sends the approved card and masked image, and nothing else from the draft; the site address and contact stay in the shared case and are not sent to the model. When the shared version already has a stored decision, that decision is returned without a new call. When the call or storing its result fails, the case stays without a decision and the next attempt calls the model again. | <!-- src/screens/tech/approve/decision.ts:69-82 · src/ai/decision/decide.ts:283-318 --> `src/screens/tech/approve/decision.ts` |
| Model | Firebase AI Logic in `InferenceMode.PREFER_IN_CLOUD`, JSON schema, the manufacturer PDFs and the masked image inline, and a `checkPartStock` function; when an action in the catalogue lists parts, the first round forces that call. An answer whose `inferenceSource` is not `in_cloud` is discarded. | <!-- src/ai/decision/decide.ts:586-597 · src/ai/decision/decide.ts:283-318 · src/ai/decision/decide.ts:305-317 · src/ai/decision/decide.ts:135-139 --> `src/ai/decision/decide.ts` |
| What the model may choose | A decision kind, an action id from the network's approved catalogue and citations. Steps, safety notes and parts come from data, never from the model. | <!-- src/ai/decision/decide.ts:1-7 · src/ai/decision/decide.ts:141-149 · src/ai/decision/decide.ts:358-419 --> |
| Checks in code | Each quote is searched for in the cited PDF: when it is on another page, the page number is corrected to the page where it is; when the page text is not available, only a quote the network already verified is kept. A warranty position (`COVERED`, `NOT_COVERED` or `INSUFFICIENT_EVIDENCE`) needs a quote copied verbatim from the pack documentation, with its page, shown to the technician to judge: code checks that the quote has at least 20 characters and is in the page text, on a page with the whole word warranty, warranties, guarantee, guaranteed or coverage, and does not judge what it means; a document without page text does not count, even with a quote the network verified. A malformed or unconfirmed quote, or a warranty position without a confirmed clause, rejects the entire answer. An accepted correction replaces the first answer in full. Two rejected answers yield `NEEDS_REVIEW` with the reason "No citation". Code writes every decision summary. A model-proposed claim requires COVERED with a verified clause. An approved STOP rule can independently direct a claim. A malformed decision or ineligible repair action gets one correction. If the connection drops during a cloud correction, the on-device model supplies the remaining answer. A second invalid answer escalates for review. Displayed quotes preserve the source text. STOP is evaluated first, before inference, from the approved symptom, severity, available error codes and versioned device pack. Symptom phrases match from the start of a word. Reopening a case combines current matches with previously recorded rule IDs that still exist in that device pack version, so an unavailable fault code cannot erase a stop. The instruction, decision kind and citations always come from the pack. A matching rule supplies the exact instruction and bypasses the model. Only a matched rule’s own source can be cited, linked when its quote identifies one verified document on the stated page. Action, model and warranty citations are omitted online and offline. A proposed stop without a matching rule goes to network review. The technician's qualifications are checked; STOP rules from data replace the steps. | <!-- src/ai/decision/decide.ts:227,241,420,447 · src/ai/decision/stopView.ts:24 · src/rules/stop.ts:83 · src/screens/tech/approve/decision.ts:45 --> |
| No connection | Gemini Nano picks from the saved catalogue only, without documents; the decision says "Offline — confirm when connected". | <!-- src/ai/decision/decide.ts:29 · src/ai/decision/decide.ts:340-357 · src/ai/decision/decide.ts:564 --> |
| Network side | Queue triage and reply drafts use `PREFER_ON_DEVICE` with the SDK source shown; the warranty claim check reads the warranty PDF in `ONLY_IN_CLOUD`. All inputs are approved shared data. | <!-- src/ai/queue-triage/triage.ts:121-146 · src/ai/reply-draft/reply.ts:198-202 · src/ai/claim-check/check.ts:138-159 --> |

### What leaves the device and why

| Stays on the device | Leaves, after approval |
|---|---|
| Raw photo, its EXIF/GPS metadata, the raw note, voice audio, the raw device log, the private case draft | Up to six card fields (equipment, serial number, symptom, work done, next step, severity), the masked JPEG, its SHA-256, the version hash, mask count and approval time; the site address and site contact only when the technician ticks **Share site address** |

<!-- src/lib/privacy/payload.ts:5 · src/screens/tech/approve/preview.ts:98-120 · src/screens/tech/approve/Screen.svelte:396-415,426 · src/screens/tech/approve/session.ts:30-65 -->

The network needs an identified device and a description of the fault to decide; it does not need a customer's face, badge or Wi-Fi password. The **What leaves** screen shows both columns before approval. <!-- src/screens/tech/approve/Screen.svelte:396-415 -->

Every AI result carries a source badge whose text comes only from the SDK `inferenceSource` (or **Manual** / **Demo fixture**). The photo check and the decision screen add the measured time and the bytes sent; the other badges (queue triage, reply draft, mask re-check, close summary, library) show the source only. For a cloud decision the bytes are the size of the JSON request built for the SDK, counted before it is sent, not a network capture. <!-- src/ui/Badge.svelte:1-8 · src/lib/contracts.ts:23-26 · src/screens/tech/check/PhotoCheck.svelte:164,216 · src/screens/tech/decision/Decision.svelte:70 · src/ai/decision/decide.ts:147,317 · src/screens/network/queue/Screen.svelte:167,180 · src/screens/tech/mask/CaseMasks.svelte:154 -->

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
| Firebase AI Logic | `ONLY_ON_DEVICE` (Gemini Nano), `PREFER_ON_DEVICE`, `PREFER_IN_CLOUD`, `ONLY_IN_CLOUD`, function calling, PDF input | <!-- src/lib/ai/onDevice.ts:47 · src/ai/queue-triage/triage.ts:141 · src/ai/decision/decide.ts:590 · src/ai/claim-check/check.ts:159 --> |
| App Check | reCAPTCHA Enterprise, started on the first cloud call (`startAppCheck`), so screens that stay on the device never load the reCAPTCHA script; the debug token only in local dev on `localhost` and dropped from production builds | <!-- src/lib/firebase/app.ts:33-37 · src/lib/firebase/app.ts:45-64 · src/lib/firebase/app.ts:66-72 · src/lib/firebase/auth.ts:13 · src/lib/firebase/remote-config.ts:15 --> |
| Authentication | Anonymous sign-in before cloud calls, when `VITE_ENABLE_ANON_AUTH=true` | <!-- src/lib/firebase/auth.ts:4-17 · package.json:15 --> |
| Cloud Firestore | Demo sessions, shared cases, catalogue, library, parts stock; access by membership and permission. Approving a case and deciding a claim are accepted only with their audit event written in the same batch | <!-- firestore.rules:39-61 · firestore.rules:82-90 · firestore.rules:327 · firestore.rules:382 · src/screens/tech/approve/session.ts:47-65 --> |
| Remote Config | Cloud model name and a kill switch for sending approved cases to the cloud | <!-- remoteconfig.template.json:2-12 · src/lib/firebase/remote-config.ts:7-25 · src/ai/decision/decide.ts:599-608 --> |
| Hosting | Single-page app from `dist` | <!-- firebase.json:6-21 --> |

## Commands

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

Apache License 2.0, see [LICENSE](LICENSE). The bundled font under `public/fonts/allo/` is under the SIL Open Font License 1.1 ([LICENSES/OFL-1.1.txt](LICENSES/OFL-1.1.txt)). The demo photographs under `public/demo/` were generated for this project with an image generation model and are licensed under Apache-2.0 with the rest of the repository ([public/demo/README.md](public/demo/README.md)). <!-- package.json:6 · REUSE.toml:3-7 -->
