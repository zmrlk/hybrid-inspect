# RedactBay | Washer visit · video script

English, 2:55 including the end card. Captions: [video.en.srt](video.en.srt). What to record and how: [SHOT-LIST.md](SHOT-LIST.md).

The [WV-7 operator script](../../tests/e2e/screens/tech/path/ACCEPTANCE.md#film-and-operator-script) is the same path without Gemini Nano, from Add customer through the network reply to payment; the film stops at the reply.

The film follows one visit: add the customer → add the washer from a nameplate photo → photograph the fault → next step with a manual quote, or STOP → send the case to the network → the network replies → the technician reads the reply.

**Badge rule.** The source badge on screen is whatever the app shows on that take: **On device** or **Cloud** from the Firebase AI Logic `inferenceSource`, **Manual** for work done by hand. The column *Badge on screen* says what the shot needs. If a take shows a different badge, keep the take and use the fallback line, or record the shot again. Never add a badge in editing.

| # | Time | Shot | On screen and action | Badge on screen | English voice-over |
|---|---|---|---|---|---|
| 1 | 0:00–0:14 | The problem | Close-up of `wv-01.png`: the washer display with E21 and a paper slip with a phone number. Title: **RedactBay**. | none | A washing machine has stopped with water in the drum. The technician's photo shows the fault code, and a customer's phone number. Today that photo goes to the service network unchanged. |
| 2 | 0:14–0:28 | Add the customer | Technician, 390 px. **Customers → Add customer**. Type *Ari Sample*. Tap **Use demo address**; hold the line *Demo address: fictional, nothing was looked up.* **Save customer**. | none | RedactBay starts with the customer. The address can come from the browser's location on request. For this film we use a fictional demo address. |
| 3 | 0:28–0:50 | Add the washer | **Add device → Add nameplate photo**, pick `wv-01.png`. Hold *Reading the nameplate on this device…*, then model **WV-7**, serial **WV7-25-04417** and the badge. **Save device**. | **On device** | The technician photographs the nameplate. Gemini Nano reads the model and serial number right here on the laptop, through Firebase AI Logic in on-device-only mode. Nothing has left the device. |
| 4 | 0:50–1:08 | Photograph the fault | On Ari's washer choose **Photograph fault** and pick the demo photo *Does not drain, E21, water left in the drum* (`wv-01.png`). Check runs; hold the badge with its time and the personal-data finding in the left grid cell. | **On device** | Now the fault photo, linked to Ari's washer. Nano checks the image, finds the phone number and drafts the service card, all locally. |
| 5 | 1:08–1:28 | Next step with a quote | Fault card: **Empty the drum and clean the drain filter**, *From fault code E21*, citation card **Velqorvex WV-7 service manual · p. 14** with its quote. Tap **Use this fault**. | none (code match) | The E21 code maps to one approved action from the manufacturer's catalogue, with a quote from page fourteen of the service manual. The model may choose from this list. It never writes repair steps. |
| 6 | 1:28–1:44 | STOP | Separate draft: `wv-03.png` with the note *Water under the machine near the socket. Felt a tingle… E51*. Hold the STOP banner *Do not touch the machine. Switch off the circuit at the breaker and stop work.* | none (rule in code) | A different visit: water near the socket and a tingle from the cabinet. A manufacturer stop rule wins over any model. Stop work, switch off the breaker. |
| 7 | 1:44–2:08 | What leaves | Back on Ari's case: **Review what leaves → Choose grid area → left → Check masked export → Continue to approval**. Show both columns of **What leaves**, tick the confirmation, tap **Approve & send to network**. | **On device** on the re-check, if shown | The phone number is painted out into a new image, and checked again on the device. What leaves: the card fields and the masked photo. Ari's name, address and phone stay here. Only now does the network get a case. |
| 8 | 2:08–2:30 | The network replies | Network desk, 1440 px. Open the new case from the queue: masked photo, card, no customer name. Reply options with the page 14 quote. Pick **On-site repair · Empty the drum and clean the drain filter**, tap **Send reply →**, hold **Reply sent.** | queue badge as shown | The service desk sees the approved case, and replies built from the same catalogue, each with its manual quote. If a stop rule matched, stop would be the only reply. |
| 9 | 2:30–2:45 | The technician reads it | Technician: **Messages**, then the job's **Network case** card: *On-site repair · Empty the drum and clean the drain filter* with the manual title, page and quote. | none | Back at the washer, the reply is waiting: the repair, the manual, page fourteen. |
| 10 | 2:45–2:55 | End card | Text: *Raw photo stayed on the device. Only the approved case left.* · redactbay.web.app · github.com/zmrlk/hybrid-inspect · Apache-2.0 · *All brands and people are fictional.* | none | RedactBay. Private work on the device, an approved case for the network. Built with Firebase AI Logic and Gemini Nano. |

## Fallback lines

Use these when a take does not show the live badge the shot needs. The picture must then show **Manual**.

| Shot | Use when | English voice-over |
|---|---|---|
| 3 | Nano unavailable; **Demo: use a fictional nameplate photo** | Without Gemini Nano the demo fills in the nameplate from a fictional photo. The badge says Demo fixture, so nobody mistakes it for AI. |
| 4 | Nano unavailable; **Fill card manually** | Without Gemini Nano the technician fills in the card and confirms the masks by hand. The badge says Manual. |
| 7 | No re-check badge on screen | The phone number is painted out into a new image without location data. What leaves: the card fields and the masked photo. Ari's name, address and phone stay here. |

## Notes for the edit

- Shorten waits for Nano with a visible cut. Never remove or overlay a badge.
- Shots 1, 3 and 4 use the same synthetic photo `public/demo/washer/images/wv-01.png`; shot 6 uses `wv-03.png`.
- No music with lyrics, no third-party logos, no real addresses. The browser shows only the app window (see SHOT-LIST.md).
