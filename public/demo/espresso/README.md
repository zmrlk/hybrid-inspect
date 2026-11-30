# Brevaro Duo 2 espresso pack (fictional)

Knowledge pack and five demo cases for a two-group espresso machine. Brevaro, the Duo 2, every serial
number and the person named in case 05 are fictional. Regenerate everything with
`python3 scripts/demo/espresso/generate.py` (Python 3, standard library only, byte-for-byte reproducible).
The photographs in `images/` are generated images; see [../README.md](../README.md) for their origin. The generator renders illustrated placeholders that replace them; restore them with `git checkout -- public/demo/espresso/images`.

| File | What it holds |
|---|---|
| `duo2-service-manual.pdf` | 4-page manual: identification, group head, spare parts, warranty terms |
| `duo2-service-manual.txt` | The same text per page, for reading without a PDF parser |
| `pack.json` | Contract records (`src/domain/records.ts`): library entry, pack, approved field action, device, van and warehouse stock |
| `cases.json` | Demo cases with the expected photo check, privacy result, card, decision, citation and stock after the visit |
| `images/` | 1024×768 PNG: legible nameplate, nameplate under glare, nameplate of an uncovered model, leaking group head |

| Case | Shows |
|---|---|
| espresso-01 | Leak at group 2, two gaskets in the van: fix on site, manual page 2 cited, one gasket left |
| espresso-02 | Same fault with an empty van: the repair waits for a gasket from the warehouse |
| espresso-03 | Glare hides the serial: no recommendation, retake the nameplate photo (page 1) |
| espresso-04 | Plate shows a Duo 3, which the pack does not cover: escalate (page 1) |
| espresso-05 | iPhone capture; the note names a person, the approved card does not |

If the full set is late for the recording, cases 01, 02 and 03 alone still show a cited repair, a missing
part and a held recommendation.
