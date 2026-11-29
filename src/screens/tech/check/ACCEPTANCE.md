# MOJE-574 Check: device, likely fault and serial number

Scenario: the technician adds a photo; the app recognises the device and the likely fault, points to the manual pages to check and lets the serial number be read now or later. The raw photo never leaves the browser.

| # | Case | Given | Then | Test |
|---|---|---|---|---|
| A1 | Fault code on the device | Pack matched, nameplate read `errorCode` or the note names a code printed in an approved action's manual quote (`E-HP`) | Likely fault = that action, labelled "From fault code", with manual page and quote; no model call | unit `faultFromCode` |
| A2 | No code, Gemini Nano available | Pack known, no code match | Nano picks one id from the pack's approved actions (schema enum, `ONLY_ON_DEVICE` through `onDevice.ts`); shown as "Likely" or "Possible" with the AI source badge from `inferenceSource`; an id outside the list or `NONE` is "No match" | unit `pickFault` with mocked guard |
| A3 | Model cannot tell | Nano returns `NONE` or fails | "No likely fault" and the manual list of the pack's actions to pick by hand | unit + screen |
| A4 | No Gemini Nano | `localStatus()` is `unavailable` | Banner "Manual mode"; the technician picks the device model from the packs and the fault from the pack's actions; no AI badge, `manual` instead | unit `packForCard`, E2E without Nano |
| A5 | Pick is kept | Technician confirms a fault | Card `nextStep` = the action title from the catalogue (never model text); approval of an earlier export is withdrawn as for every card change | screen |
| A6 | Manual pages | A fault is chosen | Citation card: manual title, page, quote, link to the PDF page; "What to check" leads to `#/tech/docs` (MOJE-318) | screen |
| B1 | Serial on the first photo | Nameplate legible | Serial filled, pack matched, badge "Read" | existing `checkOriginal` |
| B2 | Serial missing | Read returns no serial | Case continues; row says "Serial number · to add"; pack known by model alone when one pack fits; fault suggestion still works | unit `packForCard` |
| B3 | Serial later from a nameplate photo | "Add nameplate photo" with Nano | Second photo read on the device; only the serial (and the model if still empty) is filled; the photo is not stored or sent; pack is matched again (warranty is checked in Decision with the new serial) | unit `serialFromNameplate` |
| B4 | Serial later by hand | Without Nano or unreadable second photo | "Enter serial" opens the card editor; manual badge | screen |
| B5 | Serial does not fit pack | Serial against `serialPattern` fails | Existing hint "This serial number does not fit the model" | existing |
| P1 | Privacy | Any path above | No request carries the raw or nameplate photo; model calls only through the on-device guard | unit guard mock, E2E request capture |
| V1 | Layout | 390 and 1440 px | Read on both widths, numbers not cut | screenshots |

Packs: heat pump AW-9 (`E-HP`, `E-FN`), espresso Duo 2, Halvorn HX, washer Velqorvex WV-7 (`E21`, `E43`; `E51` has no action and is left to the stop rule in Decision). The washer pack is in the sandbox seed without its part stock, whose `ownerId` is not a network id.
