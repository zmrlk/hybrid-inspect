# MOJE-573 acceptance: washer pack and community knowledge

Scope: the fictional Velqorvex WV-7 washing machine pack in `public/demo/washer/`, its generator in
`scripts/demo/washer/generate.py`, and local search over community posts in `src/ai/community/`.

## User goals

1. A technician photographs a washing machine nameplate and gets the WV-7 pack: the model and serial are
   matched, and the manual pages for the fault ("what to check", "what to do") are cited.
2. The technician whose first photo misses the serial can still work; the serial is asked for later.
3. The technician sees what other technicians in the network wrote about the same error code or symptom,
   clearly marked as unverified, next to (never instead of) the approved action and the manual quote.
4. The network keeps one source of truth: approved field actions, stop rules and quotes in the pack.

## Pack cases

| # | Case | Expected |
|---|---|---|
| P1 | Every record in `pack.json` | parses against `RECORD_SPECS` |
| P2 | Pack, document and PDF | one version; `doc.pages` equals the PDF page count; page 1 states both versions |
| P3 | Every field action and stop rule | quote printed verbatim on its stated PDF page |
| P4 | Text export `.txt` | equals the PDF page for page |
| P5 | Manual chapters | "what to check" and "what to do" for: does not drain (E21), does not spin (E43), leaks, door lock (E32) |
| P6 | Error code table | every code in a case or stop rule is in the table and points to its page |
| P7 | Warranty terms | in the manual, with claim deadline and service interval equal to the pack values |
| P8 | Parts | every action part is in stock and in the PDF parts table |
| P9 | Serials | every case serial matches `serialPattern`; `matchPack` finds the pack |
| P10 | Field actions | backed by the verified manual (`checkActionSource`) |
| P11 | Brand | fictional, no hit for an existing company (searched 29.11.2026); no logo of a real brand |

## Demo cases

| # | Case | Photo | Decision |
|---|---|---|---|
| wv-01 | Karol's path: customer added, nameplate legible, E21, water left in the drum, phone on a sticky note | OK, PERSONAL_DATA (phone) | `fix_on_site` with the drain filter action, cited |
| wv-02 | Same model, nameplate out of focus, E43, will not spin | BLURRY | `collect_evidence`, `nameplate_photo` missing, serial `null` (asked for later) |
| wv-03 | Water under the machine near the socket, technician felt a tingle | OK, CLEAN | stop rule wins: `stop`, no repair steps |

## Community search cases

| # | Input | Expected |
|---|---|---|
| C1 | Error code `E21` for WV-7 | posts tagged E21 first; each hit carries the matched codes |
| C2 | Symptom text "does not drain" without a code | posts matched by keyword |
| C3 | Code in lower case or with spaces (` e21 `) | same hits as `E21` |
| C4 | Empty query (no code, no symptom) | empty list, never "all posts" |
| C5 | Unknown model or another pack | no posts from other packs |
| C6 | `limit` | at most `limit` hits, default 5; ties ordered by votes, then newest |
| C7 | Post whose `verification` is not `unverified`, or missing fields | rejected by `parseCommunityPosts` |
| C8 | File missing or offline (`fetch` fails) | `loadCommunityPosts` returns an empty list and the reason, never throws into the flow |
| C9 | Worst data: 2000-character body, 40 keywords, no votes | parsed; search still bounded and ordered |

## Invariants

1. Every post and every hit is labelled `unverified`. The search output has no field action id, no
   steps and no citation; nothing from it reaches the decision.
2. The decision for a case is the same with or without community posts: stop rules and the approved
   catalog decide. A post that suggests an unsafe shortcut (bridging the door lock) never changes a stop.
3. The decision and rule modules do not import the community module.
4. Search runs locally over the pack file; nothing is sent to the cloud.
5. No personal data: post authors are role handles (`tech_0xx`), no names, phones or addresses.
   The phone in wv-01 exists only in the input photo.
