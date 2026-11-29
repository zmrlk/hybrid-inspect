# MOJE-318 acceptance: Documentation and "Ask the manual"

Scope: the technician's Documentation screen (`src/screens/tech/docs/`), the excerpt answer in
`src/ai/ask-manual/excerpt.ts`, and one link each from Case, Decision and the device station.

Entry: `#/tech/docs`. The open case comes from `?case=<id>` before the `#`, like every technician
screen, so links from Case, Decision, the station and MOJE-574 need no extra parameters.

## User goals

1. At the device, the technician opens the manufacturer documents of the device in the open case:
   manual, warranty terms, bulletins, each opening the PDF.
2. For the reported fault the screen shows "what to check" (stop rules that match the symptom or
   error code) and "what to do" (approved catalog actions of the pack), each with its page and the
   manufacturer quote. Nothing is written by a model.
3. The technician asks a question and gets an answer with a quote and the page, or "Not found in
   the documentation". The badge shows where the model really ran.
4. Community notes from other technicians appear next to, never instead of, the manual, always
   labelled unverified.

## Screen cases

| # | Case | Expected |
|---|---|---|
| D1 | Open case with a device whose pack has a verified manual | Document list: title, kind, language, page count; link opens the PDF |
| D2 | Library also has a proposed web-search document for the model | Listed under "Outside the library", labelled not verified, never used for answers |
| D3 | Symptom or error code matches a stop rule | "Stop first" item with the rule title, message, page and quote; link opens the PDF at that page |
| D4 | Pack has approved field actions | "What to do" items with code, title, page and quote; the action chosen by the case decision is first |
| D5 | Nothing matches the symptom | Stop rules section says none matched; actions still listed |
| D6 | No open case (fresh `?case=`) | One sentence and "Back to Today"; no document list from another case |
| D7 | Device has no pack or the pack has no verified document | "No verified documents for this model" and the case link; no ask form |
| D8 | Repository read fails | Error banner with "Try again"; no partial list from a previous case |
| D9 | Worst data: 120-character document title, 30-character model, long quote | Wraps; numbers and page numbers never cut; 390 and 1440 px without horizontal scroll |

## Ask the manual

| # | Case | Expected |
|---|---|---|
| A1 | Short question (≤ 120 characters), relevant pages found by local word match | Excerpt of at most 3 pages goes to a `PREFER_ON_DEVICE` model; badge from `inferenceSource` (on device with Gemini Nano, cloud otherwise) |
| A2 | Model answer whose quote is on the stated page | Answer, quote and page shown; link opens the PDF at that page |
| A3 | Quote not on the stated page, page outside the excerpt, no quote, not JSON | "Not found in the documentation"; no answer text shown |
| A4 | No page matches any word of the question | "Not found" without calling a model |
| A5 | "Search the whole PDF" (or a question over 120 characters) | `askManual` with `ONLY_IN_CLOUD` and URL context on the hosted PDF; cloud badge; same citation check |
| A6 | Model call fails (offline, quota, App Check) | Error banner, question kept, documents and checks stay visible |
| A7 | Empty question | Ask button disabled |
| A8 | What leaves the device | Question text and manual page text only; never the photo, note or customer data; hint says so |

## Community notes (MOJE-573 contract)

| # | Case | Expected |
|---|---|---|
| C1 | Washer case with code E21 | Hits from `searchCommunity` with handle, votes and matched codes, each labelled "Unverified · community" |
| C2 | Other pack, or no symptom and no code | "No community notes for this fault" |
| C3 | Community module or file missing, fetch fails | Section shows that notes are unavailable; rest of the screen works |
| C4 | A note never changes the stop rules, actions or the answer | Community section is rendered after them and feeds nothing else |

## Entries and menu

| # | Case | Expected |
|---|---|---|
| E1 | Case screen | "Documentation" link to `#/tech/docs` keeps `?case=` |
| E2 | Decision screen | Same link |
| E3 | Device station | Same link |
| E4 | Menu | The route is no longer a placeholder, so it joins `menuRoutes` (`tests/unit/app/router.test.ts`). The technician bar keeps its five tabs; Documentation belongs to the case like Case and Decision |

## Invariants

1. A quote is shown only when it is found verbatim (after whitespace and quote normalisation) on its page.
2. Only verified library documents of the device's manufacturer and model back answers (`sourceRejection`).
3. The AI badge comes only from the SDK `inferenceSource`.
4. All text from `strings.ts` (EN and PL); components from `src/ui` only.
