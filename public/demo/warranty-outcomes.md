# Warranty outcomes for the demo cases

Expected cloud decisions under `warranty-hx.pdf`. They assume the user approved cloud review and any personal details were masked. Regenerate the PDF and its citation text with `node scripts/demo/make-warranty.mjs`. Case-06 has no pump and never reaches the warranty step.

| Case | Expected outcome | Deciding clause |
| --- | --- | --- |
| case-01 | INSUFFICIENT_EVIDENCE | 1.4, page 1 — routine inspection found no defect to claim. |
| case-02 | INSUFFICIENT_EVIDENCE | 1.4, page 1 — vibration is documented, but the faulty component is unknown. |
| case-03 | COVERED | 1.1, page 1 — the 2026 HX-1200 has a leaking mechanical seal. |
| case-04 | INSUFFICIENT_EVIDENCE | 2.2, page 2 — blur prevents reading the serial. |
| case-05 | INSUFFICIENT_EVIDENCE | 2.2, page 2 — glare obscures the serial. |
| case-07 | INSUFFICIENT_EVIDENCE | 1.4, page 1 — the alignment check did not identify the cause of vibration. |
| case-08 | INSUFFICIENT_EVIDENCE | 1.4, page 1 — the pressure drop alone does not establish a defect or a missing strainer. |
| case-09 | COVERED | 1.1, page 1 — the 2026 HX-1200 seal still drips after shutdown. |
| case-10 | NOT_COVERED | 3.3, page 3 — the broken impeller vane has scorch marks. |
| case-11 | NOT_COVERED | 2.1, page 2 — the year segment 22 places the unit outside warranty. |
| case-12 | INSUFFICIENT_EVIDENCE | 2.2, page 2 — a new photo is needed to read the serial. |
