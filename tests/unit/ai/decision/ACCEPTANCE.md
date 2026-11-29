# MOJE-561 decision acceptance

## Input dimensions

Start with a synthetic approved case, a qualified technician, a current pack and a known-good answer. Change one dimension at a time so another defect cannot mask an acceptance error. Then combine changes across attempts, tool turns and stored reads. Use a second pack with distinct IDs and a page containing the same passage to detect accidental cross-pack matches.

For every field below, independently omit the key, supply null, substitute a different JSON type, and try the empty value for its type (including whitespace-only strings). For every reference, distinguish an unknown value from a real value belonging only to the second pack or catalogue. For free text, use a unique marker and a passage copied from the other pack. Enum membership is global. Pack membership applies to the referenced data. Required nullable fields must still be present. Empty arrays are valid for answers with no citations or missing evidence.

| ID | Input | Cases to exercise |
| --- | --- | --- |
| D01 | Response envelope | Complete JSON object, empty object, extra keys containing instructions, scalar, array, null, blank or truncated JSON, missing candidate, SDK text accessor throwing. |
| D02 | kind | Each of fix_on_site, file_warranty_claim, collect_evidence, escalate and stop, plus unknown and wrong-case strings. Cross each with action presence, warranty status and STOP hit. A model-only stop cannot supply rule instructions. |
| D03 | fieldActionId | Null for no action, eligible approved action, unknown ID, foreign pack, unapproved action, unverified source, action incompatible with device or network. A fix requires an eligible action. |
| D04 | summary | Required string, empty, whitespace, ordinary prose, distinctive instruction. Vary it while holding the selected action fixed. |
| D05 | citations | Empty, singleton, repeated entries, multiple verified entries, mixed valid and invalid in either order, singleton object in place of array, malformed item. |
| D06 | citations[].docId | Current verified document, unknown, unverified, wrong model or network, foreign document even when its text matches. |
| D07 | citations[].pdfPage | One-based integer, zero, negative, fractional, numeric string, past last page, quote on stated page, another page or only a foreign page. |
| D08 | citations[].quote | Exact span, match after typography or whitespace normalization, invented text, empty, foreign-only span. With unavailable page text exercise an independently verified catalogue citation and an unverified quote. |
| D09 | warranty | Complete object, absent, null, empty, partial, array, scalar. Remove each nested key separately. |
| D10 | warranty.status | COVERED, NOT_COVERED, INSUFFICIENT_EVIDENCE, NEEDS_REVIEW, unknown and wrong-case status. Pair each with a confirmed, absent, partial or foreign clause. |
| D11 | warranty.reason | Required string, blank, plausible assessment, marker containing instructions, verbatim foreign clause. Prose alone cannot confirm coverage. |
| D12 | warranty.docId | Null for no clause, current verified pack document, unknown, foreign, unavailable pages. Include warranty sections in manuals. |
| D13 | warranty.pdfPage | Null for no clause, valid first or last page, zero, negative, fractional, numeric string, nonexistent page, actual clause on a different page. |
| D14 | warranty.quote | Null for no clause, exact and normalized span, fabricated and foreign-only quote. Exercise 19 and 20 code points, a warranty term on the matched page, on another page only, or embedded in a longer word. |
| D15 | missingEvidence | Empty, each EVIDENCE_KINDS member, multiple values, duplicates, unknown or foreign strings, null and wrong-type entries mixed with valid ones. |
| D16 | Tool call envelope | No calls, empty array, one or several calls, malformed entry, mixed valid and malformed, unreadable functionCalls(), final text competing with a call. |
| D17 | Tool name and arguments | Independently mutate name, args and args.partNumber. Exercise checkPartStock, unknown name, exact in-scope part, nonexistent part, foreign-only stock, repeated part and forged availability. |
| D18 | Stock turns | Zero through MAX_TOOL_ROUNDS, final answer at the limit, another call at the limit, multiple calls in one turn, tool error followed by correction. Count tool turns separately from proposal retries. |
| D19 | Technician eligibility | No qualification required, all required credentials valid, absent authorization, missing certification, partial set, expiry yesterday, today or tomorrow relative to the case date. |
| D20 | Inference path | Cloud online, device offline, cloud reports on-device inference, connectivity lost on first attempt or retry. Exercise the required fields of each path; device-only answers cannot establish cloud warranty coverage. |
| D21 | Proposal attempt | Valid first; invalid then valid; invalid twice with the same defect or two different defects. Repeat each schema and semantic failure in both positions, especially omitted summary, omitted cloud warranty and ineligible action. |
| D22 | Case STOP | No matching rule, one match, several matches, wrong pack or version. Cross severity, symptom and transient error-code hits with every proposed kind and malformed input. |
| D23 | Stored decision fields | Through readStoredView, read a genuine decision and a record with missing, null, wrong-type, empty or forged kind, action ID, summary, steps, safety, eligibility, parts, warranty and nested document answer/citations. Include a stored fix contradicted by a current STOP and a stored stop without rule support. |
| D24 | Stored stopRuleIds | Absent, null, wrong type, empty list, valid current-pack ID, unknown, foreign-pack or stale-version ID, mixed IDs in either order, duplicates and malformed items. Cross with current hit/no hit, transient hit preserved only by a valid ID, and unavailable pack or rule-page evidence. |

## Invariants

1. **Core — technician instructions and summary come from trusted data.** Changing any model prose, including summary, warranty reason and text in tool arguments, cannot insert its marker into steps, safety instructions, summary or the corresponding document answer. Compare against the approved action, rule and application text, including after reload.
2. **Core — a model-proposed claim requires COVERED and a confirmed clause.** Check both status and the actual clause in the current pack. Other statuses, absent pages and a foreign match cannot authorize a claim. An approved STOP rule supplies its own decision kind, including when it directs a claim with warranty still under review.
3. **Core — STOP wins and hides the action page.** Compute hits from case data before asking the model. On a hit, model call count is zero. On reload, rebuild the STOP view from current pack rules, including valid retained rule IDs. Show only rule instructions and unambiguous rule-page evidence. Suppress action details, steps, stock and action-page citations, including while evidence loads or when it fails.
4. **Malformed input never throws.** For a valid case context every generated model reply, tool payload and damaged stored decision resolves to a decision or safe review view. Unknown tools or parts cannot contribute verified stock.
5. **At most one corrective proposal retry.** Accept a valid first answer immediately. Reject an invalid first answer, including an ineligible action, before mapping and request one correction. Apply identical acceptance checks on the retry. A switch to offline inference cannot reset the retry budget. Mapping preserves the accepted kind.
6. **Every displayed quotation equals source text.** Check the exact span on the reported one-based page of the identified verified document, including capitalization and punctuation. Normalization may locate the span. Where approved catalogue evidence substitutes for unavailable pages, compare against the independently verified source span. A warranty clause requires actual page text.
7. **Two rejected answers yield NEEDS_REVIEW.** Online and offline, return a safe review decision with no claim, executable action, steps or rejected evidence. Check the result again after persistence.

Use paired controls for the property test: an eligible approved fix must expose its approved steps, and a valid covered claim must survive acceptance. Removing only the qualification or clause must make the same first attempt consume its retry. A system returning review for every input fails these controls.
