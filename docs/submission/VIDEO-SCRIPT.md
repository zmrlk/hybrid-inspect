Draft on MOJE-114-next cb4898fd20a168e6a175990c721ad17fb47cdb51; final version after feature freeze (G5, Sun 12:00 CET)

# RedactBay | Devpost recording script

English narration. Cut to 2:50. Record the running application with synthetic data. Screen IDs refer to the frames in `design/gemini/screenshots/`. In the evidence column, **Hosted** means `tests/e2e/integration/hosted.spec.ts`. Keep the actual SDK badge in frame. Nano timing for the recording log is [TBD-NANO]. The measured cloud examples are 2.0 s / 64 KB and 3.6 s / 565 KB. Use those captions only over their matching takes.

| Time | Screen | Picture and action | Voice-over | What the shot establishes |
|---|---|---|---|---|
| 0:00–0:12 | S01 → T01 | Open the technician workspace. Cut to the visit list. | Service photos and controller logs can expose customer details. RedactBay lets technicians review them on the device and choose what the cloud receives. | Separate entry points and roles. `tests/e2e/screens/start/screen.spec.ts:20`, Hosted:132. |
| 0:12–0:32 | T02 → T03 | Capture the synthetic nameplate. Inspect the local read and apply masks. Hold the On device badge and 0 B sent. | At the heat pump, the technician takes a photo of the nameplate and adds a service note. Gemini Nano reads the plate here in Chrome through Firebase AI Logic. The technician checks the reading and masks identifying details on the device. The local model has sent zero bytes. | Local capture and correction. `tests/e2e/screens/tech/capture/screen.spec.ts`, `tests/e2e/screens/tech/check/screen.spec.ts:52`. |
| 0:32–0:48 | T04 | Hold What leaves. Inspect the masked preview, then approve. | Before sharing anything, the technician opens What leaves. Look at the image the warranty desk can receive. The mask is already in place. The technician reviews the service card beside it and approves this version for a cloud decision. | Preview matches approved payload. `tests/e2e/screens/tech/approve/screen.spec.ts:86`. |
| 0:48–1:08 | T05 → T07 | Hold cloud badge, warranty citation and FA-104. Complete checks and close. | The cloud response points to the warranty text behind the decision. Its badge shows where the answer came from, how long it took and how much data went out. The technician follows the approved action, checks off the work and closes the heat pump visit as fixed. | Source, catalogue action and durable closure. Hosted:216–233, `tests/e2e/screens/tech/decision/screen.spec.ts:52`. |
| 1:08–1:31 | L01 → L02 → L03 → L04 → L05 | Read controller export, sanitize, approve, diagnose, confirm simulator write, compare readings. | On the laptop, the technician opens a controller export. We can see the readings before any changes. The next screen cleans the log and shows the card for approval. Diagnosis leads to a catalogue action. After checking the prerequisites, the technician runs the reset in the simulator and compares the readings before and after. | Separate read, approval, controlled write and verification. `src/screens/tech/device/Station.svelte:107–135,305`. |
| 1:31–1:50 | T05 → N02 → T08 | Ask network. Send gasket approval on desktop. Hold the same reply on phone. | At the espresso machine the partner lacks authorization. The technician asks the network to review this case. At the desk, a reviewer approves a replacement gasket for this machine. The technician can read that same reply in the case conversation on the phone. | Reply crosses devices. Hosted:141–160. |
| 1:50–2:06 | T01 → case detail → T07 | Open C-2288, confirm arrival, close and show gasket line. | On arrival, the technician matches the serial number and confirms the symptom with the site contact. At close, the repair uses a gasket from the van. Reopening the visit shows exactly which part was booked against this job. | Arrival and persisted van part. Hosted:262–278. |
| 2:06–2:28 | T06 → T07 / N01 | Hold SR-04. Request review, select second visit, close and submit. Keep queue open alongside. | The last pump carries a stop instruction. The technician keeps it isolated and locked out, requests review and records that a second visit is needed. Watch the pump row on the desk screen while the technician sends the warranty claim. Its status changes to submitted without anyone refreshing the queue. | Safety stop and live Firestore queue. Hosted:164–184. |
| 2:28–2:50 | N03 → T07 | Reject & send quote. Keep the phone open alongside the desk. Hold the returned claim status. | A person at the warranty desk now opens the claim and chooses to reject it and send a quote. The desk shows the claim as unjustified. Watch the phone beside it. Warranty claim changes to unjustified while the technician is still looking at the closed visit for that pump. | The decision reaches the open visit live. Record after #166 lands. [Hosted:186–194 at #166](https://github.com/zmrlk/hybrid-inspect/blob/c0aba21bca9ec52f6074aae90761db56d02371be/tests/e2e/integration/hosted.spec.ts#L186-L194). |

## MOJE-216 capture list

| Case | Screens in recording order | Viewport width (px) |
|---|---|---|
| Jury entry | S01 | 1440 |
| D1 heat pump | T01, T02, T03, T04, T05, T07 | 390 |
| Controller simulator | L01, L02, L03, L04, L05 | 1440 |
| D2 espresso | T05, T08, T01 with case detail, T07 | 390 |
| D2 espresso | N02 | 1440 |
| D3 pump | T06, T07 before submission and on live return | 390 |
| D3 pump | N01 live queue, N03 adjudication | 1440 |
