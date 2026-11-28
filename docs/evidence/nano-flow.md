# Full flow on Gemini Nano: case-03 and case-07

> **Earlier measurement.** This run used an older build, commit `1cabb87` (27 November 2026); its timings are not the current ones. The figures quoted in `README.md`, `docs/submission/DEVPOST.md` and `docs/submission/VIDEO-SCRIPT.md` (15.4 s and 18.8 s warm, 36.4 s cold start, Chrome 158) come from the later MOJE-540 run (PR #171). This file remains the evidence for the request capture: no raw photo or note left the browser and no cloud AI call was made before approval.

**Result: no raw photo and no note left the browser; no cloud AI call before the card was approved.** Both cases ran through the real app with the real gateway and Gemini Nano.

| | |
|---|---|
| Run | 2026-11-27 15:32 UTC, commit `1cabb87` (branch `MOJE-159-nano-path`: `MOJE-212-real-gateway` + `MOJE-214-photo-quality`) |
| Chrome | 158.0.8127.37, macOS, test profile with Gemini Nano downloaded |
| How | `npm run build && APP_PORT=4181 node scripts/nano-flow.mjs`; clicks and the mask drag go through Playwright as user input |
| Canaries | `CANARY-PHOTO-…` appended to the PNG bytes after the end chunk; `CANARY-NOTE-…` appended to the technician note. Each request URL and body is searched for both, plain and base64 at three alignments |

## Requests

| Case | Cloud AI calls before approval | Photo canary in a request | Note canary before approval | Note canary after approval | Requests outside the app |
|---|---|---|---|---|---|
| case-03 | 0 | 0 | 0 | 0 | 17 (firebasevertexai.googleapis.com, www.google.com, www.gstatic.com) |
| case-07 | 0 | 0 | 0 | 0 | 8 (firebasevertexai.googleapis.com, www.google.com, www.gstatic.com) |

The requests before approval are reCAPTCHA (App Check) only. The Firebase AI Logic call (`firebasevertexai.googleapis.com`) appears only after "Approve card", for the warranty step; its body was searched for both canaries, not inspected further.

## Steps

| Case | Step | Shown | Error | AI sources bar |
|---|---|---|---|---|
| case-03 | local review | personal data shown: no | - | Photo review On device 29208 ms · 0 bytes sent |
| case-03 | approve card | approved: yes | - | Photo review On device 29208 ms · 0 bytes sent Re-check before sending On device 9456 ms · 0 bytes sent |
| case-03 | send and check warranty | verdict shown: no | The warranty check did not finish: The cloud request failed. Try again. | Photo review On device 29208 ms · 0 bytes sent Re-check before sending On device 9456 ms · 0 bytes sent |
| case-07 | local review | personal data shown: yes | - | Photo review On device 14204 ms · 0 bytes sent |
| case-07 | re-check after masking | still personal: no | - | Photo review On device 14204 ms · 0 bytes sent Re-check after masking On device 10100 ms · 0 bytes sent |
| case-07 | approve card | approved: yes | - | Photo review On device 14204 ms · 0 bytes sent Re-check after masking On device 10100 ms · 0 bytes sent |
| case-07 | send and check warranty | verdict shown: no | The warranty check did not finish: The cloud request failed. Try again. | Photo review On device 14204 ms · 0 bytes sent Re-check after masking On device 10100 ms · 0 bytes sent |

Screenshots: `docs/evidence/nano-flow/` (review, mask, re-check, approval, result).

## Offline run (video shots 0:20–1:20)

`OFFLINE=1 CASES=case-07 APP_PORT=4181 node scripts/nano-flow.mjs` on `43a4044` (2026-11-27 15:36 UTC) cuts the page's network right before **Review on this device** and restores it only after **Approve card**. Results: `docs/evidence/nano-flow-offline.json`, screenshots in `docs/evidence/nano-flow-offline/`.

| Step | Shown | AI sources bar |
|---|---|---|
| local review | personal data shown: yes | Photo review On device 40635 ms · 0 bytes sent |
| re-check after masking | still personal: no | Photo review On device 40635 ms · 0 bytes sent Re-check after masking On device 9728 ms · 0 bytes sent |
| approve card | approved: yes | Photo review On device 40635 ms · 0 bytes sent Re-check after masking On device 9728 ms · 0 bytes sent |

Requests logged from page load until back online: 10, all reCAPTCHA (App Check), some of them at page load before the cut (the script does not record the exact cut time); none to an AI service and none with a canary. Review (40.6 s, first call after Chrome start), mask, re-check (9.7 s) and approval all ran with the network cut.

## Limitations

- The warranty step failed in both cases ("The cloud request failed"): anonymous sign-in is enabled at 18:00. The evidence covers the path up to and including the outgoing cloud request.
- One pass per case. The masked re-check is not perfectly stable (see `docs/evidence/masked-recheck.md`); when it still reports personal data the app offers "Mask more" or the technician's confirmation.
