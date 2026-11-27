# Video shots: recording log

Shots of `docs/video-script.md` (PR #10) recorded by `scripts/record-shots.mjs`. The files stay outside the repo in `~/Karol/Kod/Artefakty/hybrid-inspect/nagrania/2026-11-27-v2/` (WebM, VP9, 1440×900, 30 fps).

| | |
|---|---|
| App | commit `e7a23a2` (branch `MOJE-216-record-shots`: latest UI from `MOJE-213-how-it-works` + `MOJE-159-nano-path` + `MOJE-215-faster-review`) |
| Chrome | 158.0.8127.37, Gemini Nano test profile, real gateway, `ONLY_ON_DEVICE`; one review before recording so the model is loaded |
| No-model shot | Playwright Chromium (no Gemini Nano), commit `e7a23a2` |
| Overlays | a cursor dot (pointer moves and clicks) and, while the page is offline, a "Network: offline" badge bottom left. Both reflect real input and the real network state set through Playwright; the app UI is not changed |
| Data | demo photos and notes from `public/demo/cases.json` only; a fresh test profile with no tabs, bookmarks or notifications |
| How | `SHOTS=local,how APP_PORT=4181 OUT_DIR=… node scripts/record-shots.mjs`; `SHOTS=nomodel` for the no-model shot; `CLOUD=1` adds the cloud shots |

## Files

| File | Script time | Seconds | What is on screen | Edit note |
|---|---|---|---|---|
| `01-case07-offline-review.webm` | 0:20–0:55 | 25.3 | case-07 demo photo, network cut (badge "Network: offline"), Review on this device, Photo is usable, Personal data in the photo, disabled Approve card | The on-device review takes about 13 s; cut the wait, keep the "On device · ms · 0 bytes sent" line legible. |
| `02-case07-mask.webm` | 0:55–1:04 | 6.3 | Mask personal data, drag over the badge on Photo to redact, Apply mask | — |
| `03-case07-recheck.webm` | 1:04–1:12 | 9.0 | Re-check after masking On device, No personal data found, Approve card enabled | The re-check takes about 9 s; cut the wait. |
| `04-case07-approve-edit.webm` | 1:12–1:20 | 11.0 | Approve card, What will be sent, edit Next step, "Changed after approval. Approve again before sending.", approve again | — |
| `07-how-it-works.webm` | 2:25–2:45 (support) | 10.0 | How it works page scrolled; Firebase services and For judges | The For judges flag names are wrong for Chrome 158 (MOJE-161); re-record after the fix. |
| `06-no-model-consent.webm` | 2:00–2:17 | 10.4 | Playwright Chromium without Nano, case-01, Review in the cloud, consent warning | Narration says "no local model" but the screen says "not downloaded yet" (MOJE-161). Consent not sent: the cloud step waits for anonymous sign-in. |

Every frame was checked as a contact sheet (one frame every 3–4 s) before this log was written.

## Not recorded yet

| Script time | Why |
|---|---|
| 0:00–0:20 | Staged footage and inserts (case-04 blur, case-05 glare); not an app recording. |
| 1:20–1:55 case-03 cloud verdict, quote, parts, repair steps | The warranty step fails until Karol enables anonymous sign-in (about 18:00); `CLOUD=1` records it afterwards. |
| 1:55–2:00 case-10 NOT_COVERED | Same cloud dependency. |
| 2:17–2:25 Cloud badge after consent | Same cloud dependency. |
