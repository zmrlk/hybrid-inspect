# RedactBay · Devpost submission text

Category: Web (Chrome). Demo: https://redactbay.web.app. Each technical sentence has its source as `file:line` in an HTML comment; the comments are for review and are dropped when the text is pasted into Devpost.

## Inspiration

A technician standing at a broken heat pump, espresso machine or industrial pump has a photo, a short note and sometimes a device log. The photo can show a customer's face or a badge, the log can hold the customer's Wi-Fi password, and the next step depends on a manufacturer manual the technician does not have open. Sending all of that to a cloud tool to get an answer is the easy path and the wrong one. We wanted the device to decide what the cloud is allowed to see.

## What it does

RedactBay has two sides: a technician app (phone for photos, laptop connected to the device) and the manufacturer's service network (case queue, case, warranty claim, document library, parts). <!-- src/screens/start/Start.svelte:125-126 · src/screens/tech/today/route.ts:4 · src/screens/network/queue/route.ts:4 -->

1. **Check on the device.** Gemini Nano, through Firebase AI Logic in `ONLY_ON_DEVICE` mode, checks photo quality, reads the nameplate, finds personal data on a 3×3 grid and drafts a service card. The voice note and the device log are cleaned on the device too. <!-- src/lib/ai/onDevice.ts:42-56 · src/screens/tech/check/review.ts:42-60 · src/ai/note-cleanup/clean.ts:5-10 · src/device/sanitize/sanitize.ts:1-12 -->
2. **Mask and approve.** The technician masks what the model found. The export is a new JPEG without EXIF/GPS, checked again on the device. **What leaves** shows what stays on the device and what will be shared: six card fields and the masked JPEG, plus the site address and site contact only when the technician ticks **Share site address**. Approval uploads that shared case; any change voids the approval. <!-- src/lib/redaction/mask.ts:6 · src/screens/tech/approve/preview.ts:57-65,84-120 · src/lib/privacy/payload.ts:5 · src/screens/tech/approve/Screen.svelte:303-307,372-373 · src/screens/tech/approve/session.ts:29-45 -->
3. **Decide in the cloud.** Only the approved card and masked image go to cloud Gemini, with the manufacturer PDFs and a parts-stock function; the site address and contact are not sent to the model. The answer is one next step: fix on site with an action from the network's approved catalogue, file a warranty claim, collect missing evidence, escalate, or STOP. Its quotes are checked against the manual pages. A decision already stored for the shared version is reused; after a failed call the next attempt asks the model again. <!-- src/screens/tech/approve/decision.ts:66-87 · src/ai/decision/decide.ts:295-329 · src/ai/decision/decide.ts:132-139 -->
4. **Work at the device from a laptop.** The station reads the controller log over Web Serial, sending only the export command. <!-- src/device/serial/index.ts:1-13 · src/device/serial/index.ts:103-112 · src/screens/tech/device/route.ts:4 -->
   The log is cleaned on the device: code rules drop Wi-Fi credentials, coordinates and contact data, and Gemini Nano keeps only verbatim technical fragments of notes. <!-- src/device/sanitize/sanitize.ts:1-12 -->
   Cloud Gemini diagnoses from the approved readings, and code compares them with the thresholds stored in the approved catalogue action (`FieldAction.thresholds`), citing the manual page. <!-- src/ai/device-diagnosis/diagnose.ts:94-95 · src/ai/device-diagnosis/diagnose.ts:142-146 · src/ai/decision/decide.ts:57-75 · src/domain/records.ts:189,202 -->
   A command from the action is written only after the technician confirms it, only to the in-browser simulator, never to read-only key prefixes such as identity, counters, safety cut-outs and the customer's Wi-Fi, and with its interlocks checked again against a fresh read. <!-- src/device/control/index.ts:1-5 · src/device/control/index.ts:72-86 · src/domain/device-profile/index.ts:105-106,142 · src/screens/tech/device/station.ts:38-48,159-163 -->
   A before/after table shows what the write changed. <!-- src/screens/tech/device/station.ts:50-80 · src/screens/tech/device/Station.svelte:109-110 -->
5. **Hand over to the network.** The network sees the shared case, not the draft, and checks warranty claims against the warranty PDF. <!-- src/screens/tech/approve/preview.ts:86-100 · src/ai/claim-check/check.ts:138-159 -->

Every AI result shows its source from the SDK `inferenceSource` (On device, Cloud, Manual or Demo fixture). The photo check and the decision screen also show the time and the bytes sent; for a cloud decision the bytes are the size of the JSON request built for the SDK, counted before it is sent. <!-- src/ui/Badge.svelte:1-8 · src/lib/contracts.ts:23-26 · src/screens/tech/check/PhotoCheck.svelte:137,181 · src/screens/tech/decision/Decision.svelte:30-31 · src/ai/decision/decide.ts:144,326 -->

## How we built it

- **Svelte 5, TypeScript, Vite**, Firebase JS SDK 13.4.0. <!-- package.json:19-34 -->
- **Firebase AI Logic** in four modes, each chosen for the data it may see: `ONLY_ON_DEVICE` for raw material, `PREFER_IN_CLOUD` for the decision (any answer that is not `in_cloud` is discarded), `ONLY_IN_CLOUD` for the warranty claim check, `PREFER_ON_DEVICE` for short network texts. <!-- src/lib/ai/onDevice.ts:47 · src/ai/decision/decide.ts:328-329,670 · src/ai/claim-check/check.ts:159 · src/ai/queue-triage/triage.ts:141 -->
- **The model chooses, code decides.** The cloud model returns a decision kind, a catalogue action id and quotes. Code checks that the action is approved for this device and that each quote is in the cited PDF: a quote found on another page gets that page number, a quote found on no page is dropped. A warranty position (covered, not covered, missing evidence) needs a quote copied verbatim from the device's documentation, with its page, shown to the technician to judge; code checks that it is on a page about warranty, not what it means. After a dropped quote or a position without a clause the model is asked once more, and if that does not help the warranty becomes "needs review" marked "No citation". Code writes every decision summary. A model-proposed claim requires COVERED with a verified clause. An approved STOP rule can independently direct a claim. A missing or ineligible repair action gets one cloud retry and otherwise escalates for review. Displayed quotes preserve the source text. Under STOP the technician sees the rule’s instruction. Only a matched rule’s own source can be cited, linked when its quote identifies one verified document on the stated page. Action, model and warranty citations are omitted online and offline. A proposed stop without a matching rule goes to network review. Code also checks that the technician holds the needed qualifications and applies STOP rules kept as data. <!-- src/ai/decision/decide.ts:392-455 · src/ai/decision/decide.ts:226-262 · src/ai/decision/decide.ts:371-388,424-435,486-604,624-637,647-663 · src/rules/stop-rules.json -->
- **Function calling** for part stock: when an action in the device's catalogue lists parts, the first round forces `checkPartStock`, answered from Firestore data. <!-- src/ai/decision/decide.ts:316-326 · src/ai/decision/decide.ts:214-222 -->
- **Offline:** without a connection Gemini Nano picks from the saved catalogue only and the decision is marked "Offline — confirm when connected". <!-- src/ai/decision/decide.ts:354-364 · src/ai/decision/decide.ts:634-635 -->
- **App Check** with reCAPTCHA Enterprise, started on the first cloud call, **anonymous Authentication**, **Firestore** with membership rules for demo sandboxes, **Remote Config** for the cloud model name and a kill switch, **Hosting**. <!-- src/lib/firebase/app.ts:45-64 · src/lib/firebase/auth.ts:11-17 · firestore.rules:39-61 · src/lib/firebase/remote-config.ts:7-25 · firebase.json:6 -->
- **Firestore Security Rules with an audit trail.** Approving a case and deciding a warranty claim are accepted only when the matching audit event, with the same actor, is written in the same batch; the rules check that it exists once the batch is applied. The rules are tested on the Firestore emulator (`npm run test:rules`) as part of acceptance. <!-- firestore.rules:82-90 · firestore.rules:327 · firestore.rules:382 · package.json:14 · tests/rules/approveDecision.test.ts -->
- Three fictional device families with their own manuals, catalogue and stop rules: a heat pump, an espresso machine and an industrial pump. <!-- public/demo/heat-pump/pack.json · public/demo/espresso/pack.json · public/demo/halvorn/pack.json · src/rules/stop-rules.json -->

## Challenges we ran into

- **`ONLY_ON_DEVICE` is not a guarantee by itself.** In SDK 13.4.0 a request in this mode goes to the cloud when Chrome has no `LanguageModel` API or the Chrome adapter is missing. We refuse to build the model in that case and reject any answer whose `inferenceSource` is not on-device. <!-- src/lib/ai/onDevice.ts:36-56 · src/lib/ai/onDevice.ts:60-67 -->
- **Gemini Nano ignores `responseSchema`.** The JSON schema has to go in `promptOptions.responseConstraint`. <!-- src/lib/ai/onDevice.ts:39-40,48 -->
- **`PREFER_IN_CLOUD` can answer on the device.** Such an answer skipped the PDFs and the stock tool, so we discard it and run the guarded offline path instead. <!-- src/ai/decision/decide.ts:328-329 -->
- **Tools and JSON together.** With a JSON schema Gemini answered without calling tools, and a forced call is refused together with a JSON mime type, so the first round forces the stock call with a plain config. Gemini 3 also rejects a function-call turn stripped of its thought signatures, so the model turn goes back verbatim. <!-- src/ai/decision/decide.ts:316-325 · src/ai/decision/decide.ts:348-350 -->
- **Keeping the debug token out of the bundle.** Aliasing `import.meta.env` makes Vite inline every `VITE_*` value, so each variable is read by its full name and the App Check debug token is only set in dev on `localhost`. <!-- src/lib/firebase/app.ts:15-22 · src/lib/firebase/app.ts:33-37 -->

## Accomplishments that we're proud of

- With Gemini Nano, the on-device review and the mask re-check send 0 B from the device; in our network-capture run no AI request left the browser before approval. Approval then uploads the shared case. <!-- docs/evidence/nano-flow.md -->
- Cloud decisions on the hosted app, as shown on the badge in one automated run against the live model: 3.1 s and a 61 KB request for the heat-pump path without Gemini Nano (action FA-104), 2.1 s and a 114 KB request for a new visit photo (case-05) with an unreadable nameplate. On-device photo check with Gemini Nano through the Check screen (Chrome 158, 390 px wide): 15.4 s and 18.8 s warm, 36.4 s on a cold start, 0 B sent from the device.
- Screens that stay on the device (Today, Customers, Profile) send no request outside the app's own origin, not even the reCAPTCHA script: App Check starts only on the first cloud call. Measured on a production build: 0 requests on each of the three screens. <!-- src/lib/firebase/app.ts:45-64 · src/lib/firebase/app.ts:66-72 · src/lib/firebase/auth.ts:13 -->
- A cloud quote that is on no page of the cited manual never reaches the technician; a quote on another page is shown with its real page. <!-- src/ai/decision/decide.ts:241-252 -->
- The source label on the badge cannot be written by a screen: it comes only from the SDK (or Manual / Demo fixture). <!-- src/ui/Badge.svelte:4-5 -->

## What we learned

- The privacy boundary has to be enforced in code at the call site: mode flags, an `inferenceSource` check on every response and an allow-list for the payload. <!-- src/lib/ai/onDevice.ts:64 · src/lib/privacy/payload.ts:100-113 -->
- A model that only chooses from approved data is easier to trust and to check than one that writes repair steps. <!-- src/ai/decision/decide.ts:5-6 -->
- Small on-device models do better with narrow questions: the review asks separate quality, presence and privacy questions. <!-- src/lib/ai/local.ts:160-162 -->

## What's next

- Test the technician flow on a phone without Gemini Nano, including iPhone.

## Built during the contest

Everything in the repository was built during the submission period. The first commit, `373c4ba`, is dated 27 November 2026; at commit `7f274e5` (28 November 2026) the history holds 788 commits, 423 of them without merges, all dated 27–28 November 2026. The only code that existed before the contest is the open-source dependencies listed in `package.json`, used under their licenses, and the Allo variable font in `public/fonts/allo/`, under the SIL Open Font License 1.1. <!-- package.json:18-33 · REUSE.toml:3-7 · LICENSES/OFL-1.1.txt -->
