# Video shots: recording log

Shots of `docs/video-script.md` (PR #10) recorded by `scripts/record-shots.mjs`. The files stay outside the repo under `~/Karol/Kod/Artefakty/hybrid-inspect/nagrania/` (WebM, VP9, 1440×900, 30 fps). Every file was checked as a contact sheet of frames before it was listed here.

| | |
|---|---|
| Local shots | `2026-11-27-v2`, app commit `e7a23a2`, Chrome 158.0.8127.37, Gemini Nano test profile, real gateway |
| Cloud shots | `2026-11-27-v4`, app commit `bcae20f` (adds the latest UI of MOJE-212/213/155, MOJE-152 and the `other`-finding rule of MOJE-215), served by the Vite dev server (`DEV=1`) because App Check accepts the debug token only in dev builds on localhost |
| No-model shot | `2026-11-27-v4`, Playwright Chromium (no Gemini Nano), commit `bcae20f`, dev server |
| Overlays | a cursor dot and, while offline, a "Network: offline" badge bottom left; both reflect real input and the real network state set through Playwright |
| Data | demo photos and notes from `public/demo/cases.json`; fresh test profile, no tabs, bookmarks or notifications |
| How | `SHOTS=local,how APP_PORT=4181 OUT_DIR=… node scripts/record-shots.mjs`; cloud: `DEV=1 CLOUD=1 SHOTS=cloud,how`; no model: `DEV=1 CLOUD=1 SHOTS=nomodel` |

## Files

| File | Script time | Seconds | What is on screen | Edit note |
|---|---|---|---|---|
| `2026-11-27-v2/01-case07-offline-review.webm` | 0:20–0:55 | 25.3 | case-07, network cut ("Network: offline" badge), Review on this device, On device · ms · 0 bytes sent, Photo is usable, Personal data in the photo with grid cells, Approve card disabled | The on-device review takes about 13 s; cut the wait. |
| `2026-11-27-v2/02-case07-mask.webm` | 0:55–1:04 | 6.3 | Mask personal data, drag over the badge on Photo to redact, Apply mask | — |
| `2026-11-27-v2/03-case07-recheck.webm` | 1:04–1:12 | 9.0 | Re-check after masking On device · 0 bytes sent, No personal data found, Approve card enabled | The re-check takes about 9 s; cut the wait. |
| `2026-11-27-v2/04-case07-approve-edit.webm` | 1:12–1:20 | 11.0 | Approve card, What will be sent, edit Next step, "Changed after approval. Approve again before sending.", approve again | — |
| `2026-11-27-v4/05-case03-cloud-verdict.webm` | 1:20–1:55 | 49.7 | case-03 own review and approval, Send and check warranty, Cloud badge with ms and KB sent, Covered by warranty, Why this recommendation? quote page 1, Mechanical seal kit HX-SEAL-1200 €134 4 in stock, repair steps, card Work done / Next step | Parts come from the demo fallback, not Firestore (see below); do not use the 1:40–1:48 narration "Gemini calls the Firestore catalogue" with this take. |
| `2026-11-27-v4/08-case10-not-covered.webm` | 1:55–2:00 | 28.3 | case-10, Not covered, quote on page 3 ("Scorch marks on an impeller vane are evidence of thermal overload.") | Use the last 5 s. |
| `2026-11-27-v4/06-no-model-consent.webm` | 2:00–2:25 | 19.9 | Playwright Chromium without Nano, case-01, manual card and cloud review options, consent warning, Send photo to the cloud, Cloud badge with ms | The Cloud badge of the photo review shows ms but no bytes sent (the script expects both); the screen says "not downloaded yet", the narration "no local model". |
| `2026-11-27-v4/07-how-it-works.webm` | end card support | 9.9 | How it works with the corrected Chrome 158 flags | — |

## Parts source in the cloud shots

`.env.local` used for the recording has no `VITE_ENABLE_ANON_AUTH`, so `authEnabled` is false: the app did not sign in anonymously and `defaultCatalog()` used the demo fallback `public/demo/parts.json` (`partsSource: demo_fixture`) instead of the Firestore `parts` collection, which was still empty when recording. The model's function calls ran against that fallback. The result screen does not label the source. Re-record 1:20–1:55 after the Firestore seed and with anonymous sign-in enabled, or change the 1:40–1:48 narration and caption.

## Not recorded

| Script time | Why |
|---|---|
| 0:00–0:20 | Staged footage and inserts (case-04 blur, case-05 glare); not an app recording. |
