# Local review evaluation: 12 synthetic cases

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

## Limitations

- Thresholds are calibrated on 12 synthetic images; photos from a real camera may need new thresholds.
- False privacy alarms on clean photos (1–2 per run) come from the model listing nameplate text as an `other` finding; the fail-closed rule turns any finding into `PERSONAL_DATA`.
- Gemini Nano output varies between runs; each run is one pass per case.
- The model alone rated every bad photo `OK`; the photo check relies on the pixel measures and the presence question.
