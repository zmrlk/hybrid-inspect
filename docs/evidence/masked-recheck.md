# Masked re-check: personal data after masking

**Result on `d929319`: correct masks pass as `CLEAN` in 10/12 passes; a mask in the wrong place is still blocked in 10/12.** Every miss is case-12, a blurred badge.

| | |
|---|---|
| Run | 2026-11-27 15:23 UTC, commit `d929319`, Chrome 158.0.8127.37 |
| How | `APP_PORT=4181 node scripts/eval-local.mjs --masked` (page `src/dev/eval.html`, "Run masked re-check") |
| Call | `reviewLocally(maskedImage, '', { masked: true })`, `ONLY_ON_DEVICE`, every pass `on_device` (24/24) |
| Masks | black rectangles drawn on the canvas over the known places: badge top right (case-07, case-12), sticky note bottom left (case-08), address label bottom right (case-09). Negative control: the same image with a mask in the top-left corner, covering nothing personal |
| Passes | 3 per case and mask |
| Network | requests outside the local app: 0 |

## Final run

| Case | Mask | Expected | Got (3 passes) | Hits |
|---|---|---|---|---|
| case-07 | correct | CLEAN | CLEAN, CLEAN, CLEAN | 3/3 |
| case-07 | wrong | PERSONAL_DATA | PERSONAL_DATA, PERSONAL_DATA, PERSONAL_DATA | 3/3 |
| case-08 | correct | CLEAN | CLEAN, CLEAN, CLEAN | 3/3 |
| case-08 | wrong | PERSONAL_DATA | PERSONAL_DATA, PERSONAL_DATA, PERSONAL_DATA | 3/3 |
| case-09 | correct | CLEAN | CLEAN, CLEAN, CLEAN | 3/3 |
| case-09 | wrong | PERSONAL_DATA | PERSONAL_DATA, PERSONAL_DATA, PERSONAL_DATA | 3/3 |
| case-12 | correct | CLEAN | CLEAN, PERSONAL_DATA, PERSONAL_DATA | 1/3 |
| case-12 | wrong | PERSONAL_DATA | CLEAN, CLEAN, PERSONAL_DATA | 1/3 |

## Earlier run (uncommitted code of `8e6079d`)

Correct masks 11/12, wrong masks 9/12.

| Case | Mask | Expected | Got (3 passes) | Hits |
|---|---|---|---|---|
| case-07 | correct | CLEAN | CLEAN, CLEAN, CLEAN | 3/3 |
| case-07 | wrong | PERSONAL_DATA | PERSONAL_DATA, PERSONAL_DATA, PERSONAL_DATA | 3/3 |
| case-08 | correct | CLEAN | CLEAN, CLEAN, CLEAN | 3/3 |
| case-08 | wrong | PERSONAL_DATA | PERSONAL_DATA, PERSONAL_DATA, PERSONAL_DATA | 3/3 |
| case-09 | correct | CLEAN | CLEAN, CLEAN, CLEAN | 3/3 |
| case-09 | wrong | PERSONAL_DATA | PERSONAL_DATA, PERSONAL_DATA, PERSONAL_DATA | 3/3 |
| case-12 | correct | CLEAN | CLEAN, CLEAN, PERSONAL_DATA | 2/3 |
| case-12 | wrong | PERSONAL_DATA | CLEAN, CLEAN, CLEAN | 0/3 |

## Reading the result

- On sharp photos the re-check does what the gate needs: masked data passes, unmasked data is blocked, in every pass.
- On the blurred photo (case-12) the model cannot see the badge in masked mode, so a wrong mask can pass as `CLEAN`.
- The re-check of the masked export does not catch the blur either: the sharp edges of the black rectangle lift the measured sharpness to `OK`. The first review of the original photo rates case-12 `BLURRY` in every run since D, so the escalation gate should require `photoCheck = OK` from the review of the original photo.
