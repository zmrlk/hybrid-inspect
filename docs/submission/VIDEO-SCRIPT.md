Final script after feature freeze (G5), checked against MOJE-114-next f608da251640d509c9ee6ea3b79f2c394a54c513

# RedactBay | Devpost recording script

English narration, 360 words (about 2.2 words per second). The cut runs 2:55 and the last caption ends at 2:55 ([`video.en.srt`](video.en.srt)). Judges may score from the video and the description alone, so every claim below is shown on screen in the running application with synthetic data.

Screen IDs refer to the frames in `design/gemini/screenshots/`. In the evidence column, **Hosted** means `tests/e2e/integration/hosted.spec.ts`. Keep the SDK source badge in frame whenever a model answers. The heat pump brand is **Tavmelby**: record the D1 and laptop takes on a build that already shows it.

Timing marks:

- **[CUT]**: the real wait is longer than the shot and is shortened in the edit. A caption states the real duration.
- Gemini Nano on a warm model takes 15–19 s for the full Check (review, privacy, nameplate): 15.4 s and 18.8 s. The cold start took 36.4 s. All three were measured in Chrome 158 for MOJE-540 (PR #171); `docs/evidence/nano-flow.md` is an earlier run on an older build.
- Use the cloud time and bytes only as they appear on the badge in that take. The bytes are the size of the request built for the SDK, counted before it is sent.

| Time | Screen | Picture and action | Voice-over | What the shot establishes |
|---|---|---|---|---|
| 0:00–0:10 | S01 → T01 | Open the jury start page and click **Technician · Phone 390**. Hold the visit list. | Service photos and controller logs can expose customer details. RedactBay checks them on the device. The visit list works offline and sends nothing. | Separate entry points per role. App Check starts only on the first cloud call, so local screens make no request. `tests/e2e/screens/start/screen.spec.ts:20`, `src/lib/firebase/app.ts:50`, `tests/e2e/screens/tech/customers/screen.spec.ts:5` (requests outside the page: none). |
| 0:10–0:34 | T02 → T03 | Photograph the synthetic Tavmelby nameplate and type a note. On Check, hold the steps Review, Privacy and Nameplate as they tick off with **x of 3**. **[CUT]** the wait, then hold **On device · NN s · 0 B**. Caption: *Full check 15–19 s, shortened*. | At a Tavmelby heat pump, the technician photographs the nameplate and adds a note. Gemini Nano runs in Chrome through Firebase AI Logic. It reviews the photo, checks privacy and reads the plate, step by step. On a warm model that takes fifteen to nineteen seconds. The badge comes from the SDK: on device, zero bytes sent. | Local capture, step progress and the full-time badge. `tests/e2e/screens/tech/capture/screen.spec.ts:11`, `src/screens/tech/check/PhotoCheck.svelte:221`, `src/screens/tech/check/review.ts:72`. |
| 0:34–0:50 | Mask → T04 | Mask the areas Nano flagged. Open **What leaves**, hold the masked preview and card, then approve. | The technician masks what Nano flagged. What leaves shows the exact image and card the warranty desk would receive. The technician approves this version for a cloud decision. | The preview matches the approved payload. `tests/e2e/screens/tech/mask/screen.spec.ts:92`, `tests/e2e/screens/tech/approve/screen.spec.ts:86`. |
| 0:50–1:08 | T05 → T07 | Hold the **Cloud** badge with its time and KB, the warranty citation and **FA-104**. Tick the safety checks and steps, then close. | The cloud answer cites the warranty text behind it. Its badge shows the source, the time and the request size. The technician follows catalogue action FA-104 and closes the visit as fixed on the first visit. | Source badge, catalogue action and durable closure. Hosted:211–237, `tests/e2e/screens/tech/decision/screen.spec.ts:52`. |
| 1:08–1:26 | L01 → L02 → L03 → L04 → L05 | Read the controller export, sanitize, approve, diagnose, confirm the interlocks, write the reset in the simulator and compare readings. | On the laptop, a controller export is read, cleaned and approved before diagnosis. The catalogue action unlocks a reset in the simulator only after its interlocks are confirmed. Then the readings are compared before and after. | Separate read, approval, controlled write and verification. `src/screens/tech/device/Station.svelte:113–132`, `:303`, `tests/unit/screens/tech/device/station.test.ts:17`, `:28`. |
| 1:26–1:46 | T03 → Mask → T04 → T05 | In a Chrome profile without Gemini Nano: hold **Manual mode · No local model**, fill the card, draw two masks, **Check masked export**, tick the confirmation and hold **Checked without on-device model · confirmed by you**. Approve and hold **FA-104**. | Without Gemini Nano, the visit still works. The technician fills in the card and draws the masks by hand, then confirms they cover all personal data. What leaves says: checked without on-device model, confirmed by you. Only the masked export goes to the cloud. | Path without the local model reaches a cloud decision, and the raw photo is never in the model request. Hosted:284–338, `tests/e2e/screens/tech/check/screen.spec.ts:99`, `tests/e2e/screens/tech/mask/screen.spec.ts:191`, `src/screens/tech/approve/Screen.svelte:359`. |
| 1:46–1:54 | S01 → N01 | Enter **Service network · 1440** from the start page. Switch **Role:** from Administrator to Coordinator and watch the menu shrink. | On the network side, the menu follows the role. A coordinator sees cases and devices. An administrator sees everything. | Role-dependent menu and a working switcher after entry from the start page. `tests/e2e/screens/network/_shell/screen.spec.ts:83`. |
| 1:54–2:10 | T05 → N02 → T08 | C-2288: **Ask network** on the phone. Send the gasket reply on the desk. Hold the same reply on the phone. | At an espresso machine, the partner has no authorization, so the technician asks the network. A reviewer approves a replacement gasket, and the reply appears in the case conversation on the phone. | The reply crosses devices. Hosted:145–164. |
| 2:10–2:20 | Case detail → T07 | C-2288: tick both arrival checks, **Confirm arrival**, close as fixed and hold the **BRV-GSK-58** van line. | On arrival, the technician matches the serial number and confirms the symptom. At close, the gasket is booked from the van. | Arrival and the persisted van part. Hosted:265–282. |
| 2:20–2:36 | T06 → T07 / N01 | C-2291: hold **STOP · Rule SR-04**, **Send STOP claim**, tick the second visit, close and **Send warranty claim**. Keep the desk queue open alongside. | An industrial pump carries stop rule SR-04. The technician keeps it locked out, sends the claim and records a second visit. On the desk, the queue row turns to submitted without a refresh. | Safety stop and the live Firestore queue. Hosted:168–186. |
| 2:36–2:52 | N03 → T07 | **Adjudicate C-2291**, **Reject & send quote**. Keep the phone on the closed visit and hold **Warranty claim: unjustified**. | At the warranty desk, a person rejects the claim and sends a quote. On the phone, the closed visit shows the claim as unjustified, live. The model drafts. People decide. | The desk decision reaches the open Close screen without a reload (PR #166). Hosted:188–196. |
| 2:52–2:55 | Title | RedactBay over a still of the two windows. | RedactBay. | — |

The cut leaves 5 s of the 3:00 limit for the YouTube fade. The end card has no repository or demo address until both are public (`docs/evidence/name.md`). MOJE-124 adds them before publishing.

The [WV-7 operator script](../../tests/e2e/integration/golden-case/ACCEPTANCE.md#film-and-operator-script) covers the separate paired take from Add customer through the network reply to Paid.

## Before recording

- Record on the build that will be submitted. Write its SHA and date in the MOJE-216 recording log.
- Phone takes at 390×844, desk and laptop takes at 1440×900. Hide personal tabs, bookmarks and notifications.
- The Nano profile has Gemini Nano downloaded and warmed with one Check before the take. The second profile has no local model.
- Reset the sandbox before each paired take (MOJE-335). Two windows share one sandbox: the desk opens it, the phone joins with the code.
- If a shot does not match the screen, change its voice-over line and its caption together, or drop the shot.

## MOJE-216 capture list

Takes are grouped by setup. Edit in the time order above.

| Take | Case | Screen | Width (px) | Used at |
|---|---|---|---|---|
| 1 | Jury entry | S01 → T01 | 1440, then 390 | 0:00 |
| 2 | D1 Tavmelby heat pump, Nano profile | T02, T03, Mask, T04, T05, T07 | 390 | 0:10–1:08 |
| 3 | Controller simulator, Tavmelby | L01, L02, L03, L04, L05 | 1440 | 1:08 |
| 4 | D1 heat pump, profile without Nano | T02, T03, Mask, T04, T05 | 390 | 1:26 |
| 5 | Network roles | S01 → N01 with the role switcher | 1440 | 1:46 |
| 6 | D2 espresso C-2288, paired | T05 and T08 | 390 | 1:54 |
| 6 | D2 espresso C-2288, paired | N02 | 1440 | 1:54 |
| 7 | D2 espresso C-2288 | Case detail, T07 | 390 | 2:10 |
| 8 | D3 Halvorn pump C-2291, paired | T06, T07 before submission and on live return | 390 | 2:20–2:52 |
| 8 | D3 Halvorn pump C-2291, paired | N01 live queue, N03 adjudication | 1440 | 2:20–2:52 |
