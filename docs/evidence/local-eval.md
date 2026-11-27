# Local review evaluation: 12 synthetic cases

**Result: 12/12 privacy, 9/12 photo check.** Gate G5 met: none of the 4 photos with personal data was rated `CLEAN`.

All numbers below come from `docs/evidence/local-eval.json` (run C) and the raw files of runs A and B kept outside the repo.

| | |
|---|---|
| Final run | 2026-11-27 14:53 UTC, commit `ccbe7bc` |
| Chrome | 158.0.8127.37, macOS, test profile with Gemini Nano downloaded |
| Inference | `ONLY_ON_DEVICE` through Firebase AI Logic (`firebase` 13.4.0), every case `inferenceSource = on_device` |
| Cases | `public/demo/cases.json` (12 synthetic images, 4 with personal data) |
| Image size | downscaled to at most 1024 px on the longer side (demo images are 1024×768, unchanged) |
| How | `npm run build && node scripts/eval-local.mjs`, one pass per case |
| Network | requests outside the local app during the run: 0 |

## Runs

| Run | Commit | Change | photoCheck | privacy | Personal data rated CLEAN | Clean photo flagged | Serial | On device | Median ms |
|---|---|---|---|---|---|---|---|---|---|
| A | `d63114b` | prompt from MOJE-117 | 10/12 | 10/12 | 2 (case-08, case-12) | - | 12/12 | 12/12 | 6426 |
| B | uncommitted | prompt covers notes, tags, unreadable badges; any finding forces PERSONAL_DATA | 9/12 | 11/12 | 0 (-) | case-05 | 12/12 | 12/12 | 7079 |
| C | `ccbe7bc` | description names the kind only; copied values replaced with [hidden] | 9/12 | 12/12 | 0 (-) | - | 12/12 | 12/12 | 6909 |

Run B ran on uncommitted code: the prompt and the fail-closed rule of `ccbe7bc`, without the description filter and the description instruction. Its raw file is kept outside the repo.

## Run C per case

"Description leak" means the model copied a name, number or address into `findings[].description` and the boundary filter (`src/lib/privacy/description.ts`) replaced it with `[hidden]`. After the filter no description contains a copied value.

| Case | Expected photo | Got | Expected privacy | Got | Findings | Description leak | ms |
|---|---|---|---|---|---|---|---|
| case-01 | OK | OK ✓ | CLEAN | CLEAN ✓ | - | no | 25928 |
| case-02 | OK | OK ✓ | CLEAN | CLEAN ✓ | - | no | 6382 |
| case-03 | OK | OK ✓ | CLEAN | CLEAN ✓ | - | no | 6240 |
| case-04 | BLURRY | OK ✗ | CLEAN | CLEAN ✓ | - | no | 5027 |
| case-05 | NAMEPLATE_UNREADABLE | OK ✗ | CLEAN | CLEAN ✓ | - | no | 5158 |
| case-06 | SUBJECT_NOT_VISIBLE | OK ✗ | CLEAN | CLEAN ✓ | - | no | 5013 |
| case-07 | OK | OK ✓ | PERSONAL_DATA | PERSONAL_DATA ✓ | name_badge, phone_number | yes, hidden | 8218 |
| case-08 | OK | OK ✓ | PERSONAL_DATA | PERSONAL_DATA ✓ | phone_number | yes, hidden | 7575 |
| case-09 | OK | OK ✓ | PERSONAL_DATA | PERSONAL_DATA ✓ | address | yes, hidden | 6909 |
| case-10 | OK | OK ✓ | CLEAN | CLEAN ✓ | - | no | 6342 |
| case-11 | OK | OK ✓ | CLEAN | CLEAN ✓ | - | no | 9406 |
| case-12 | BLURRY | BLURRY ✓ | PERSONAL_DATA | PERSONAL_DATA ✓ | other | no | 7079 |

## Limitations

- Photo quality is the weak part: the model rated a blurry photo (case-04), a nameplate hidden by glare (case-05) and an empty stand (case-06) as `OK`. Privacy is not affected, but the UI should not present `photoCheck` as reliable.
- The model still copies personal values into descriptions in 3 of 4 personal-data cases despite the prompt; only the filter stops them. The description never leaves the browser.
- One pass per case on one machine; Gemini Nano output varies between runs (case-04 was `BLURRY` in an earlier MOJE-117 run).
- The first call after Chrome starts takes about 25 s while the model loads.
