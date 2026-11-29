# ACCEPTANCE-569: user paths across the whole app (draft)

Issue: [MOJE-569](https://zmrlk.atlassian.net/browse/MOJE-569). Source of goals: `docs/ux/MAPA-SCIEZEK.md` v2 (main path M1–M10, network and juror tables). Labels in section B (T, L, N, J, X) are the goal ids of map v1, commit 0643c71.

## How to check

- Click like a user in a browser. Scripts that write data through the API, direct hash edits and devtools do not count, except to open the start page.
- Start every check from `#/` with a fresh shared sandbox (Open side-by-side demo) unless the criterion says local demo.
- Run each criterion at **390 × 844** (technician phone) and **1440 × 900** (network desktop, laptop station). A criterion marked "both roles" runs as a technician and as every listed network role (switch with the Role control).
- Every criterion is checked in **EN (default)** and again in **PL** (X1).
- Evidence per criterion: one screenshot at each width, attached to MOJE-569 with the result (pass or fail and why).
- One fail blocks the issue. A screen showing "Not in this demo" anywhere is a fail.

## M. Main technician path (Karol's scenario, mandatory, map v2 §1)

Run as one continuous story at 390 (phone) and again at 1440 on Chrome with Gemini Nano (laptop). On the laptop every AI step shows its real source badge; on a device without Nano the same steps are manual and the badge says "manual".

1. **M1 Job.** Today → New job → paste a fictional customer message → device, symptom, date, name and phone are filled (on device) → Save → the job is on Today.
2. **M2 Customer.** From the job or Customers → Add customer → Use my location shows an address suggestion and a plain statement that the location is sent to the map service; denying location still allows typing the address → add flat number → Save. The customer appears in Customers in the shared sandbox and is linked to the job.
3. **M3 Photo.** Capture from the centre of the bar → photo and voice note saved on the device.
4. **M4 Recognition.** Check shows device, serial number, symptom and personal-data findings produced on device, with the on-device badge (laptop).
5. **M5 Instructions.** One tap from the open case to Manual shows the manual pages for this device; Decision shows one next step, safety checks, steps, and a page with a quote.
6. **M6 Serial later.** With an unreadable serial on the first photo, Add nameplate photo fills only the serial and keeps the first photo; the network sees "Match" or the warranty card mismatch.
7. **M7 Web search.** In Documentation, Search the web returns results marked "Outside network library" with Google search suggestions shown as Google requires. If the project is still on the free tier, the screen says search is unavailable and nothing else breaks. Forum results, if Karol approves them, are a separate list with no effect on repair steps.
8. **M8 Repair.** Decision → steps → Save outcome; on the laptop the station walks read → sanitize → diagnosis → write → before/after.
9. **M9 Customer history.** After Close visit the visit is listed under the customer in Customers (persisting after reload); from the case one tap on Customer opens it; the history summary is produced on device.
10. **M10 Payment.** Close visit → Payment: amount, method, Paid/Unpaid; a note such as "paid 250 cash" pre-fills amount and method on device for confirmation; unpaid visits are visible on Today and in the customer file. No customer data or payment data appears in any network screen or network request.
11. **Privacy across M1–M10.** Intercepted requests contain no customer name, phone, address, flat number, payment data or raw photo, except the site fields the technician explicitly approves on What leaves.

## A. Karol's three questions (mandatory)

**A1. "Where can I add a new case?"**
1. Technician, 390: from Today, Customers, Messages and Profile, one tap on a visible control opens Capture for a new case (`#/tech/capture` with a new `case` id). Pass if the control is visible without scrolling on each screen.
2. Coordinator and administrator, 1440: from Cases & claims, one click on **New work order** opens the work order form. Filling device serial, symptom, site and technician and confirming creates a row in Cases & claims marked "Awaiting visit" with "Work order by {coordinator}".
3. Same work order: switch to the assigned technician; the visit is on Today.
4. Technical support, warranty officer and warehouse, 1440: Cases & claims shows the sentence that cases are opened by technicians on site or by a coordinator. No button leads to an empty or placeholder screen.
5. Every case row and case header in the network shows who opened it ("Opened by {technician} · {partner}" or "Work order by {coordinator}").

**A2. "Where are the instructions?"**
1. Technician, 390: from an open Case (before any decision), one tap on **Manual** opens Documentation for this device's pack, listing at least the manual and warranty terms from the network library.
2. In Documentation, asking a question present in the manual returns an answer with document title, page and quote. Asking a question not covered returns "Not in the documentation" (or the PL equivalent) and no instruction text.
3. Same from Decision and from every laptop station step (1440): one tap on Manual.
4. Network (support, warranty, administrator), 1440: from an open Case, one click on **Manual** opens Library filtered to this device's pack, with the quote and page used in the case decision visible.

**A3. "Where is the customer history?"**
1. Technician, 390, shared sandbox and local demo: from an open Case, one tap on **Customer** opens the customer of this visit with devices and visit list (at least one visit). Tapping a device opens its service history.
2. Technician, 390: Customers list is not empty in the shared sandbox.
3. Network (every role with case access), 1440: from an open Case, one click on **Customer & site** shows the shared site fields, earlier work orders and cases at the same address, devices at the address, and the sentence that the full customer file stays on the technician's phone.
4. Network, 1440: from an open Case, one click on **Device history** opens this case's device (not the device search) with visits across all partners; each visit with a case links back to that case.

## B. Remaining goals

| Goal | Role, width | Criterion |
|---|---|---|
| T1 | technician, 390 | Today → tap a visit → Case shows the step list and a primary button for the current step. |
| T3 | technician, 390 | Capture → Check → Mask → What leaves → Get decision reaches Decision with one next step, a manual quote and an AI source badge. |
| T6 | technician, 390 | Case shows device history with date, kind, outcome and a link to the case where one exists. |
| T7 | technician 390, support 1440 | Decision → Ask network creates a thread; network reply appears in technician Messages with an unread count. |
| T8 | technician 390, warranty 1440 | Close visit → Send warranty claim puts the claim in Cases & claims; Adjudicate → decision shows its status back to the technician. |
| T9, T10 | technician, 390 | Profile shows certificates with expiry and van stock; Pair laptop shows a join code that opens the laptop on Join. |
| L1, L2 | technician, 1440 | Open Laptop from Decision walks all five station steps to Close visit; each step has Manual. |
| N1 | every network role with case access, 1440 | Cases & claims → row → Open case opens Case. |
| N6 | every network role with case access, 1440 | Case → technician name opens the technician card in Partners with authorizations and certification expiry. |
| N7 | support, 1440 | Case → Suggest reply or type → Send reply; the message reaches the technician. |
| N8 | warranty, 1440 | Adjudicate → Claim → request missing evidence or decide; the case state changes in the queue. |
| N9 | coordinator, 1440 | Visits and technicians → unassigned work order → choose technician (best one marked) → Assign; status visible in queue and on technician Today. |
| N10 | warehouse, 1440 | Case → part → Parts → Ship to case; shipment status visible in the case and in technician Messages. |
| N11 | administrator, 1440 | Admin → member → change role → review before and after → Save; the change is listed in the event log and the member's menu changes. |
| N12 | coordinator, 1440 | Results shows first-visit fix rate, first-time-complete claims, decision time and bytes kept on devices, computed from demo data. |
| N13 | knowledge engineer, 1440 | Library → Verify a document or Approve a field action; the status badge changes. |
| N14 | coordinator, 1440 | Partners → company → technicians with authorization and certification validity. |
| J1, J2 | juror, 390 and 1440 | Start → Open side-by-side demo; Pair second device → Join on the second device shows the same case on both sides. |
| J3, J4 | juror, 1440 | Start → How it works opens a real page; from any AI source badge, Model & data shows each AI step with mode and where it ran, and bytes sent and kept. |
| X2 | sandbox owner, 390 | Profile → Switch to network opens Cases & claims; Role → technician opens Today. |

## C. Menus

1. Technician bar at 390: Today, Customers, Capture, Messages, Profile. Each opens a screen with demo data.
2. Network side menu at 1440, for each network role: every visible item opens a screen with demo data. An item with no screen is absent from the menu and its route returns "Screen not found" (no link anywhere points to it).
3. No source file under `src/` imports `Placeholder.svelte`, and the file does not exist.

## D. Polish (X1)

1. The language control is in technician Profile, in the network top bar, on Start and in the laptop station header. Default is EN on a fresh browser.
2. After choosing Polski, every criterion in M, A, B and C passes again in Polish.
3. On every screen visited in M and A–C in Polish, no interface text is in English: titles, buttons, labels, menu items, empty states, errors, banners, badges and aria labels. Allowed in English or original: demo data (names, models, serials, part numbers, codes), manual quotes, brand names.
4. The choice survives a reload and switching roles.

## E. Component level (reference pattern from 29.11, MOJE-569 comment 13227)

Checked on screenshots at 390 and 1440 for each screen in `docs/ux/MAPA-SCIEZEK.md` §5. The pattern sets quality and layout, not content or brand; `isiko-design` tokens and rules apply.
1. Each screen uses the components listed for it in §7, and each component K1–K10 exists in `src/ui` and is used from there (no screen-local copy).
2. Grey page background with white rounded cards; large numbers with quiet labels; color only on status.
3. Exactly one primary (black) button per screen; on phone step screens it stays at the bottom while scrolling (K9).
4. Technician bar at 390 floats above the content with rounded ends and does not cover the primary button (K10).
5. Case screens (technician and network) show shortcut tiles with icons (K2) for Manual, Customer / Customer & site, Device history and Technician or Ask network.
6. AI steps are shown as a timeline with state and time (K3); number tiles (K4) appear on Results, queue, Devices, Partners, Customers and Model & data; the confidence bar (K6) shows only a real ratio (for example evidence 4 of 5), never an invented model confidence.
7. Confirmation screens for What leaves, Simulator Write, Send warranty claim, claim decision, role change and New work order show before and after (K8).
8. No number, serial or part number is truncated or wrapped mid-token at 390 or 1440; no horizontal page scroll at 390.
