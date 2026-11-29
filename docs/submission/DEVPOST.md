# RedactBay

RedactBay helps field technicians turn private photos, notes and device logs into a documented next step. Gemini Nano reads the evidence on the technician’s device. Once the technician approves a masked export, cloud AI can propose an action from the service network’s catalogue. Application code checks the proposal and supplies the instructions.

## The service visit

A washer has stopped with water in the drum. A photo shows the E21 fault code and a slip with a customer’s phone number. The service desk needs the first detail. Sending the original photo would give it both.

On the technician’s laptop, Firebase AI Logic runs Gemini Nano in Chrome to check the image, identify personal data and draft the service card. For the fictional WV-7 washer, code matches E21 to an approved action. Page 14 of its manual tells the technician where to look for an obstruction. If the serial is unreadable, the technician can add it later from a second nameplate photo or type it in. Community reports are labelled unverified and have no role in selecting or validating the repair.

## How hybrid AI works

| At the device | After approval |
|---|---|
| Raw evidence is handled with `ONLY_ON_DEVICE`. The technician reviews the card, masks personal details and checks the new JPEG. Without Nano, the technician can fill in the card and confirm the masks manually. | The shared case carries the approved card and masked image. The cloud decision uses `PREFER_IN_CLOUD` to consult manufacturer documents and, when needed, check parts stock. |
| The technician can compare a likely fault with its manual page before sharing a case. | Code checks the action, qualifications and quoted source. Repair steps come from the approved catalogue. A matching manufacturer STOP rule supplies its own instruction before inference. |

## The customer’s address and payment

**Use my location** is optional. After a tap and browser permission, the browser sends latitude and longitude rounded to four decimal places to OpenStreetMap’s Nominatim service to suggest a street address. This lookup happens independently of case approval. The app discards the coordinates. Typing an address or choosing **Use demo address** skips the lookup.

The technician records a payment method and amount in the local customer history. Recording payment moves no money. On **What leaves**, the technician can separately include site details in the case for the service network. The decision model receives neither the site address nor the site contact.

## Try it as a judge

1. Open the [Chrome demo](https://redactbay.web.app). Choose **Technician · Phone 390**, add a fictional customer with **Use demo address**, then create a WV-7 job. Use **Take photo** with the [synthetic E21 image](https://redactbay.web.app/demo/washer/images/wv-01.png). Enter “Does not drain. E21 on the display.” Review the card and open the manual citation. Without Nano, select the model and complete the card manually.
2. To see a shared case, choose **Open side-by-side demo** on the start page. On the technician side, open an assigned visit, capture evidence, mask it and check **What leaves**. Approve the export and inspect the decision and its source. A private job alone has no assigned network visit. The three start-page case shortcuts open existing decisions.
3. On the network side of the same sandbox, open the case in the queue. As coordinator, use **New work order** to pick a device, enter fictional site details and assign a technician and time. Open the planned visit.

## Built during the contest

We built the Chrome technician and network workflows, synthetic equipment packs, masking and approval flow, and catalogue checks during the contest. The web app uses Svelte, TypeScript, Vite, Firebase AI Logic, App Check, anonymous Authentication, Firestore, Remote Config and Hosting. The project uses open-source dependencies and a bundled OFL font. The application code is licensed under Apache-2.0.

## Limits

The washer materials are synthetic. The start-page shortcuts cover a heat pump, an espresso machine and an industrial pump. Live on-device inference requires a compatible desktop Chrome with Nano available. Inspect the displayed source on each run. A decision labelled **Demo fixture** uses a stand-in. The privacy check assists the technician, who reviews the actual export before sharing it.
