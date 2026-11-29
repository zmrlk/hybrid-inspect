# MOJE-307: network case, queue, visits and technicians, library filter — acceptance cases

## User goals

1. A network user on a case finds the device manual, the device history, the customer and site, and who opened the case, without guessing.
2. A network user understands who creates cases (technicians in the field) and where the network creates work (New work order).
3. A coordinator creates a work order, assigns a technician, follows the visit status and plans a second visit; the visit shows on that technician's Today.
4. A knowledge engineer or coordinator opens the Library already narrowed to one device pack and model.

## Case (`#/network/case`)

| # | Input | Expected |
|---|---|---|
| C1 | Open a seeded case | Four tiles: Manual, Device history, Customer & site, Opened by |
| C2 | Manual | Library filtered to the case device's pack and model (`#/network/library?pack=…&model=…`) |
| C3 | Device history | Devices opens on the case device (`#/network/devices?from=case`); the link is named "Device history", not "History →" |
| C4 | Customer & site | Sheet with only the site fields the technician approved, earlier work orders at the same address (newest first, with status), and the sentence that the full customer file stays with the technician |
| C5 | Case without shared site fields | Customer & site says no site data was shared; no earlier orders are guessed |
| C6 | Opened by | "Opened by {technician} · {date}" and, when a coordinator created the work order, "Work order by {role}"; tile leads to that technician's visits |
| C7 | Technician name not readable | "Opened by technician" with the date; no empty label |
| C8 | Menu Devices while a case is open | Devices opens the search list, not the case device |

## Queue (`#/network/queue`)

| # | Input | Expected |
|---|---|---|
| Q1 | Open the queue | One line: cases are opened by technicians in the field after they approve what leaves the phone; the network starts work with New work order |
| Q2 | Role with `workorder.create` | "New work order" opens Visits and technicians with the form open |
| Q3 | Role without `workorder.create` | No button; the explanation stays |

## Visits and technicians (`#/network/dispatch`)

| # | Input | Expected |
|---|---|---|
| D1 | Open as coordinator | Work orders with device, symptom, site city, technician, latest visit status; technicians with their planned visits; no placeholder |
| D2 | New work order: device, site fields, symptom, technician, slot | Work order `createdBy` = current role and uid, status `scheduled`; visit sequence 1 `planned`; row appears at the top |
| D3 | Missing device, address, postal code, city or symptom | Field error, nothing written |
| D4 | No technician chosen ("Leave unassigned") | Work order `open`, no visit, row says Unassigned |
| D5 | Assign an unassigned order | Visit sequence 1 for that technician, order `scheduled` |
| D6 | Visit status | Badge shows what the technician reports (Planned, On site, Completed with outcome, Cancelled) and updates live; the coordinator may only cancel a planned visit (transition table: on site and completed belong to `case.capture`) |
| D7 | Plan next visit on an order whose last visit is completed or cancelled (seed `wo_0017`, `second_visit_needed`) | New visit with sequence = last + 1, order `scheduled` |
| D8 | Visit planned today for tech_01 | Shows on `#/tech/today` for tech_01 (same sandbox); other technicians do not see it |
| D9 | `?device=<id>` from Devices | Form opens with that device chosen |
| D10 | `?technician=<id>` from a case | List filtered to that technician, with "Show all" |
| D11 | Write rejected (rules, offline) | Error under the form or row, form keeps its values |
| D12 | Role without `workorder.assign` | Read only: no New work order, Assign or status actions |
| D13 | Worst data: long symptom, long address, long model, 390 px | Wraps; serials and case codes never cut; touch targets at least 56 px on phone |
| D14 | Language PL | Every screen text from `strings.ts` in Polish |

## Library (`#/network/library`)

| # | Input | Expected |
|---|---|---|
| L1 | `?pack=<id>&model=<model>` | Documents covering the model and field actions of the pack only; banner names the model with "Show all" |
| L2 | Unknown pack or model | Banner says nothing matches, "Show all" |
| L3 | No query | Whole library, as before |
