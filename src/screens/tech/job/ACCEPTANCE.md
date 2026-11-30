# MOJE-572 acceptance: the technician's own job, customer, payment and on-device back office

Scope: `src/screens/tech/{job,payment,customers,today}/**`, `src/ai/backoffice/**`.
The path: offer or work order → Add customer (approximate address from location, flat number) →
existing Capture/Check → visit note → quote from catalog → next visit → Paid → customer history.

## User goals

| # | Goal | Done when |
|---|---|---|
| G1 | Start a job from an offer or a work order | New job saves kind, device, fault and time; it appears on Today and in Jobs |
| G2 | Add the customer at the door | Add customer fills an approximate address after an explicit "Use my location" tap; the technician adds the flat number and phone; Save stores it on this device |
| G3 | Reach the existing photo path | "Take photo" on the job opens Capture with the job's own case id; returning to Job shows the card read by Check |
| G4 | Let the local model run the back office | Visit note draft, quote from catalog, next-visit suggestion and day summary each run on Gemini Nano with an "On device" badge from `inferenceSource` |
| G5 | Get paid | Payment shows the quoted total, method Cash / Card / Transfer, "Mark paid"; the job shows Paid and the customer history gets the visit |
| G6 | See what is unpaid and due | Today and Customers show unpaid jobs and follow-ups due |
| G7 | Juror enters the path in one click | Today "Load demo visit" creates a fictional customer and job and opens it |

## Input dimensions

| # | Dimension | Expected |
|---|---|---|
| D1 | Empty customer name | Save blocked with "Enter the customer name" |
| D2 | Empty address | Allowed; history shows "No address recorded" |
| D3 | Flat number only, no street | Saved as typed; no crash |
| D4 | Very long name and address (120+ chars) | Wraps, never cut, at 390 and 1440 |
| D5 | Location permission denied | Message "Location not shared"; fictional demo address offered; no request is made; form stays usable |
| D6 | Location times out or API missing (no `navigator.geolocation`) | Same as D5 with "Location unavailable" |
| D7 | Location granted, online | Exactly one request to OpenStreetMap Nominatim `reverse` with rounded coordinates, only after the tap; street, house number and city are filled and labelled "approximate"; coordinates are never shown or stored |
| D7a | Location granted, offline or Nominatim fails (HTTP error, timeout, empty address) | No retry; "Address lookup failed"; fictional demo address offered; manual entry works |
| D7b | Demo or recording mode ("Use demo address", "Load demo visit") | Fictional preset address; no geolocation call and no Nominatim request |
| D8 | Offline | Every step except the existing cloud decision works; no request is attempted by these screens |
| D9 | No local model (`LanguageModel` missing, `unavailable`, download refused) | Each AI action falls back: note template from the card, empty quote with catalog picker, manual next-visit date, summary computed by code; badge "Manual" |
| D10 | Model answers with invalid JSON or unknown catalog ids | Unknown ids dropped, quantity clamped to 1–10, invalid answer = manual fallback with a visible reason |
| D11 | Model invents a price | Ignored: totals come only from catalog prices in code |
| D12 | Next-visit date in the past or not ISO | Rejected; field shows "Use a future date as YYYY-MM-DD" |
| D13 | Amount empty, zero, negative or non-numeric | "Mark paid" blocked with a reason; zero allowed only as "No charge" |
| D14 | Job without a case yet | Note draft uses the fault text only; quote still works |
| D15 | Case draft missing or unreadable | Job still opens; "Photo not taken yet" |
| D16 | Stored directory from before this change (no `jobs`) | Read as zero jobs, nothing lost |
| D17 | Two tabs save at once | Last write wins per directory; the reread after save shows the stored state |
| D18 | Worst data: 20 jobs, 6 unpaid, totals in thousands | Totals with two decimals, tabular, never wrapped mid-number |

## Invariants

1. Customer name, phone, address, flat number, notes, quote and payment live only in IndexedDB `redactbay-customer-files` on this device. An E2E test that intercepts every request fails if any of them appears in a URL or body.
2. Back office prompts run only through `src/lib/ai/onDevice.ts` (`ONLY_ON_DEVICE`); a response whose `inferenceSource` is not on-device is rejected and the manual path runs.
3. The badge shows `on_device` only from a model answer, otherwise `manual` (or `demo_fixture` for seeded data). Never simulated.
4. The model never sets a price, a payment status or a date by itself: it selects catalog ids, proposes text and proposes a date; the technician confirms each.
5. The only request that carries location goes to `nominatim.openstreetmap.org/reverse`, at most once per tap, never in the background; coordinates and the address never reach Firebase or any model. Coordinates are dropped once the address is suggested.
6. Location is requested only after a tap on "Use my location", under the sentence "Your approximate location is sent to OpenStreetMap to suggest the street address. Nothing else leaves this device."
7. "Mark paid" records status, method, amount and time; it never moves money.
8. Repair steps still come only from the existing Decision screen (catalog actions with citations); the back office never writes repair instructions.
9. Every primary action has a 56 px touch target on the phone; one primary button per screen.
