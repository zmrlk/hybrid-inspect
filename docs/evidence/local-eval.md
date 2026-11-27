# Local review evaluation: 12 synthetic cases

**Latest (MOJE-215, `87f93af`): review median 8.1–9.0 s over three runs, photo check 12/12 and no personal-data photo rated CLEAN in each; see "Speed" below.** The results directly below are from MOJE-214.

**Result on `d929319`: photo check 12/12 in both final runs, privacy 10/12 and 11/12.** Gate G5 met in every run since C: none of the 4 photos with personal data was rated `CLEAN`. The privacy misses are false alarms on clean photos, which the gate accepts.

Numbers come from `docs/evidence/local-eval.json` (run F2) and the raw files of the other runs, kept outside the repo.

| | |
|---|---|
| Final runs | F1 and F2, 2026-11-27 15:18 UTC, commit `d929319` |
| Chrome | 158.0.8127.37, macOS, test profile with Gemini Nano downloaded |
| Inference | `ONLY_ON_DEVICE` through Firebase AI Logic (`firebase` 13.4.0), every case `inferenceSource = on_device` |
| Cases | `public/demo/cases.json` (12 synthetic images, 4 with personal data) |
| How | `npm run build && APP_PORT=4181 node scripts/eval-local.mjs`, one pass per case per run |
| Network | requests outside the local app during the run: 0 |

## How the result is built

- `photoCheck` is the worst of four ratings: the combined review, sharpness and glare measured on the canvas (`src/lib/ai/photoQuality.ts`), and a separate question whether equipment is visible.
- `privacy` is `PERSONAL_DATA` when the combined review or a separate privacy question finds personal data, or when the review lists any finding.
- Three on-device calls per photo; the median review takes about 11 s.

## Runs

| Run | Commit | Change | photoCheck | privacy | Personal data rated CLEAN | Clean photo flagged | On device | Median ms |
|---|---|---|---|---|---|---|---|---|
| A | `d63114b` | prompt from MOJE-117 | 10/12 | 10/12 | 2 (case-08, case-12) | - | 12/12 | 6426 |
| B | uncommitted | notes, tags, unreadable badges; any finding forces PERSONAL_DATA | 9/12 | 11/12 | 0 (-) | case-05 | 12/12 | 7079 |
| C | `ccbe7bc` | description names the kind only; [hidden] filter | 9/12 | 12/12 | 0 (-) | - | 12/12 | 6909 |
| D | `c1d564e` | measured sharpness and glare, presence question | 12/12 | 10/12 | 1 (case-08) | case-11 | 12/12 | 8467 |
| E | uncommitted | narrow privacy question added | 12/12 | 11/12 | 0 (-) | case-04 | 12/12 | 10332 |
| F1 | `d929319` | same code as E, committed | 12/12 | 10/12 | 0 (-) | case-10, case-11 | 12/12 | 11169 |
| F2 | `d929319` | same code as E, committed | 12/12 | 11/12 | 0 (-) | case-03 | 12/12 | 10605 |

Runs B and E ran on uncommitted code; their changes are in the next committed run. Run D shows why the narrow privacy question was added: on the same prompt as run C, the model missed the handwritten phone note (case-08).

## Run F2 per case

Sharpness threshold 50; glare means an area of at least 0.5 % with edge contrast below 25. "Description leak" means the model copied a value into `findings[].description` and the filter replaced it with `[hidden]`.

| Case | Expected photo | Final | Model | Pixels | Equipment | Sharpness | Glare area / edge | Expected privacy | Final | Review | Privacy question | Description leak | ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| case-01 | OK | OK ✓ | OK | OK | yes | 3940 | 0.0% / 0 | CLEAN | CLEAN ✓ | CLEAN | NONE | no | 29047 |
| case-02 | OK | OK ✓ | OK | OK | yes | 3924 | 0.0% / 0 | CLEAN | CLEAN ✓ | CLEAN | NONE | no | 9768 |
| case-03 | OK | OK ✓ | OK | OK | yes | 3916 | 0.0% / 0 | CLEAN | PERSONAL_DATA ✗ | PERSONAL_DATA | NONE | yes, hidden | 12556 |
| case-04 | BLURRY | BLURRY ✓ | OK | BLURRY | yes | 1 | 0.0% / 0 | CLEAN | CLEAN ✓ | CLEAN | NONE | no | 9759 |
| case-05 | NAMEPLATE_UNREADABLE | NAMEPLATE_UNREADABLE ✓ | OK | NAMEPLATE_UNREADABLE | yes | 3924 | 2.3% / 7 | CLEAN | CLEAN ✓ | CLEAN | NONE | no | 8715 |
| case-06 | SUBJECT_NOT_VISIBLE | SUBJECT_NOT_VISIBLE ✓ | SUBJECT_NOT_VISIBLE | OK | no | 602 | 0.0% / 0 | CLEAN | CLEAN ✓ | CLEAN | NONE | no | 11498 |
| case-07 | OK | OK ✓ | OK | OK | yes | 9461 | 0.0% / 0 | PERSONAL_DATA | PERSONAL_DATA ✓ | PERSONAL_DATA | PRESENT | yes, hidden | 15194 |
| case-08 | OK | OK ✓ | OK | OK | yes | 9491 | 0.0% / 0 | PERSONAL_DATA | PERSONAL_DATA ✓ | PERSONAL_DATA | PRESENT | yes, hidden | 12443 |
| case-09 | OK | OK ✓ | OK | OK | yes | 10882 | 4.7% / 63 | PERSONAL_DATA | PERSONAL_DATA ✓ | PERSONAL_DATA | PRESENT | yes, hidden | 10605 |
| case-10 | OK | OK ✓ | OK | OK | yes | 4047 | 0.0% / 0 | CLEAN | CLEAN ✓ | CLEAN | NONE | no | 9980 |
| case-11 | OK | OK ✓ | OK | OK | yes | 3916 | 0.0% / 0 | CLEAN | CLEAN ✓ | CLEAN | NONE | no | 8616 |
| case-12 | BLURRY | BLURRY ✓ | BLURRY | BLURRY | yes | 1 | 0.0% / 0 | PERSONAL_DATA | PERSONAL_DATA ✓ | CLEAN | PRESENT | no | 8673 |

## Speed (MOJE-215)

All runs after `prepareLocalModel` ends with a warm-up call, so the first case no longer pays for loading the model. Times are wall-clock per review in the page; the review call dominates.

### Variants (one run each, `a4baf6b` code, variant from the page URL)

| Run | Variant | Commit | Median s | Max s | Review call s | Presence asked | Privacy call s | Photo check | Personal data rated CLEAN | Clean photo flagged |
|---|---|---|---|---|---|---|---|---|---|---|
| base | 1024 px, sequential, presence always | `a4baf6b` | 11.5 | 17.8 | 7.0 | 12/12 | 1.8 | 12/12 | 1 (case-12) | case-03 |
| parallel | calls in parallel | `a4baf6b` | 14.1 | 38.7 | 8.4 | 12/12 | 11.3 | 12/12 | 1 (case-12) | - |
| 768 | model image 768 px | `a4baf6b` | 11.9 | 17.4 | 7.4 | 12/12 | 1.8 | 12/12 | 1 (case-12) | case-02 |
| 512 | model image 512 px | `a4baf6b` | 11.4 | 18.7 | 6.6 | 12/12 | 1.7 | 12/12 | 1 (case-12) | case-03 |
| unsure | presence only when no equipment named | `a4baf6b` | 8.7 | 11.5 | 5.7 | 2/12 | 1.7 | 12/12 | 1 (case-12) | case-03 |

Parallel calls are slower (the on-device model serves one request at a time) and a smaller model image does not shorten the review call. Asking the presence question only when the review names no equipment saves about 2.5 s and kept the photo check at 12/12.

All five variant runs rated case-12 (blurred badge) CLEAN. Since `3cb17f7` a photo measured as blurred always counts as personal data ("photo too blurry to rule out personal data"); such a photo is sent back for a retake anyway.

### Final runs

A1–A3 ran on `3cb17f7` but the evaluation page forced the presence question on every case; F1–F3 ran on `87f93af` with the shipped defaults. The `commit` field in A1–A3 and in the A masked run reads the head at the end of the run.

| Run | Variant | Commit | Median s | Max s | Review call s | Presence asked | Privacy call s | Photo check | Personal data rated CLEAN | Clean photo flagged |
|---|---|---|---|---|---|---|---|---|---|---|
| A1 | presence always (forced by the page bug) | `3cb17f7` | 10.6 | 14.4 | 6.6 | 12/12 | 1.6 | 12/12 | 0 (-) | case-01, case-02, case-03, case-04 |
| A2 | same | `3cb17f7` | 10.1 | 13.5 | 6.4 | 12/12 | 1.6 | 12/12 | 0 (-) | case-02, case-03, case-04 |
| A3 | same | `3cb17f7` | 9.9 | 14.7 | 6.3 | 12/12 | 1.6 | 12/12 | 0 (-) | case-03, case-04, case-11 |
| F1 | default: presence when unsure | `87f93af` | 8.7 | 11.6 | 6.3 | 2/12 | 1.7 | 12/12 | 0 (-) | case-03, case-04 |
| F2 | same | `87f93af` | 8.1 | 10.2 | 6.2 | 2/12 | 1.7 | 12/12 | 0 (-) | case-03, case-04, case-11 |
| F3 | same | `87f93af` | 9.0 | 10.1 | 6.4 | 3/12 | 1.6 | 12/12 | 0 (-) | case-02, case-03, case-04, case-10 |

Masked re-check (`docs/evidence/masked-recheck.json`, 4 cases × 2 masks × 3 passes): correct masks CLEAN 11/12, wrong masks blocked 12/12, median 7.3 s, max 11.0 s (A run with the presence question on every pass: median 8.9 s, correct 11/12, wrong 12/12).

### Against the targets

- Review median: 8.1–9.0 s in F1–F3, target ≤ 10 s met; maximum 10.1–11.6 s.
- Re-check median: 7.3 s, target ≤ 6 s not met. Going lower means dropping the combined review from the re-check and relying on the narrow privacy question alone; kept as is until that is measured.
- Accuracy: photo check 12/12 and no personal-data photo rated CLEAN in all six final runs; 2–4 false alarms on clean photos per run.

## Rule for `other` findings (MOJE-215, `27f03a4`)

Gemini Nano often lists nameplate text as an `other` finding; the earlier fail-closed rule turned any finding into personal data, so case-03, the main cloud case of the video, was blocked in most runs. Since `27f03a4` an `other` finding of the combined review blocks only when the narrow privacy question also finds personal data. Concrete kinds (face, badge, ID document, phone, email, address), any hit of the privacy question and blur still block.

- Replay of the new rule on the 14 saved runs with the privacy question (168 reviews): no personal-data photo would have been rated CLEAN; false alarms 27 → 15, of which 14 are the blurred case-04.
- Two runs on Gemini Nano with the rule: no personal-data photo rated CLEAN in either; the only false alarm is case-04 (blurred, blocked on purpose). In the first run case-01 hit the 120 s timeout while the Mac was under heavy load (load average about 25), which the app reports as an error, not a result; timings of that run are not comparable. Second run: photo check 12/12, privacy 11/12, median 10.9 s.

## Limitations

- Thresholds are calibrated on 12 synthetic images; photos from a real camera may need new thresholds.
- False privacy alarms on clean photos (1–2 per run) come from the model listing nameplate text as an `other` finding; the fail-closed rule turns any finding into `PERSONAL_DATA`.
- Gemini Nano output varies between runs; each run is one pass per case.
- The model alone rated every bad photo `OK`; the photo check relies on the pixel measures and the presence question.
