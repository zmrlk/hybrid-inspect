# Hybrid Inspect · Demo video

Target cut **2:45** including the end card. Maximum **3:00**. Read only the narration column. Captions are short overlays.

| Time | On screen | Narration | On-screen caption |
| --- | --- | --- | --- |
| 0:00–0:07 | Frame a technician’s hands at an industrial pump, with the Chrome laptop beside it. Cut to the case-07 badge in the intake photo pane, then the customer label in case-09. | A technician photographs a pump. A colleague’s badge or a customer label can end up in a cloud tool. | Hybrid Inspect · Pump service intake |
| 0:07–0:13 | Cut from the blurred case-04 photo to the glare across the case-05 serial plate. Hold the unreadable plate. | Sometimes we only spot the blur or glare back at the office. | — |
| 0:13–0:20 | At the service manager’s desk, put the Halvorn warranty PDF beside the parts list. Cut back to the technician’s laptop. | The service manager needs the warranty PDF and the parts list to plan the repair. | — |
| 0:20–0:31 | With case-07 loaded, frame the badge and **Technician note**. Set DevTools → Network → **Offline** in view, then click **Review on this device**. Keep Offline in frame. | Let’s try Hybrid Inspect on this pump. There’s a badge beside the nameplate. I’m taking Chrome offline and running the review. | case-07 · Halvorn Industrial Pumps HX-850 |
| 0:31–0:43 | Hold **Photo is usable**, then pan down the draft card from equipment and serial to symptom, work done, next step and severity. Linger on the vibration symptom. | Gemini Nano reads the photo and my note together, in one turn. The plate is legible. The draft card records vibration at full flow. | Gemini Nano · ONLY_ON_DEVICE · One JSON result |
| 0:43–0:55 | Frame **On device**, elapsed ms and **0 bytes sent**. Follow the highlighted 3×3 grid cell to **Personal data in the photo** and the disabled **Approve card** control. | The result says “On device.” Zero bytes sent. The grid points to a name and phone number on the badge. Cloud review is locked. | PERSONAL_DATA · Cloud locked |
| 0:55–1:04 | Drag a rectangle across the whole badge on **Photo to redact**. Click **Apply mask** and hold on the exported image. | I draw a box over the badge. The export repaints those pixels and strips the metadata, including GPS. | Redacted export · EXIF and GPS removed |
| 1:04–1:12 | Show the fresh **On device** result for the export, **No personal data found**, and the newly enabled **Approve card**. Open **What will be sent**. | Nano checks the exported image again. This time it finds no personal data. | CLEAN · On-device re-check |
| 1:12–1:20 | Hold **What will be sent** on the actual masked image and allow-listed fields. Approve, edit one field and frame **Changed after approval. Approve again before sending.** | Here’s exactly what would be sent. If I change the card, I have to approve it again. | Only allow-listed fields |
| 1:20–1:29 | Restore the network. Cut explicitly to case-03, HX-1200, serial HX1200-26-0624. Show its own clean review and approved preview, then submit for warranty review. | Back online, here’s a different pump. Its seal is leaking. I send this pump’s approved inspection. | case-03 · Leaking seal · ONLY_IN_CLOUD |
| 1:29–1:40 | Frame the **Cloud** result with its ms and bytes, then the **Covered by warranty** heading. Point to the always-visible **Why this recommendation?** section and hold the returned quote beside clause 1.1 in the PDF. | Gemini reads the four-page warranty. This 2026 unit is covered. Page one says, “A leaking mechanical seal is a covered defect.” | COVERED · Clause 1.1 · Page 1 of 4 |
| 1:40–1:48 | Frame the parts row for **HX-SEAL-1200**, mechanical seal kit, including the returned stock count. Keep the part number legible. | Gemini calls the Firestore catalogue for the matching seal kit. Here’s the stock count. | Firestore catalogue · Function calling |
| 1:48–1:55 | Hold the returned repair steps. Frame them alongside the case-03 card fields **Work done** and **Next step** so the manager can see what already happened. | Here are the repair steps. My note shows a pressure check scheduled for Friday. | — |
| 1:55–2:00 | Five-second cut to case-10. Frame the scorched vane, **NOT_COVERED**, page 3 and the clause 3.3 quote together. | This scorched impeller is excluded under clause three point three. | case-10 · NOT_COVERED · Clause 3.3 · Page 3 |
| 2:00–2:10 | Switch to the same app in a browser without the local model. Load clean case-01. Frame the manual-card option and the cloud photo-review consent control together. | This browser has no local model. I can fill out a manual card or ask for a cloud photo review. | Same app · Local model unavailable |
| 2:10–2:17 | Hold on the warning that the photo leaves the device. After it can be read, explicitly select consent and start the cloud photo review. | It tells me the photo will leave this device. I agree to send it. | Photo leaves the device with consent |
| 2:17–2:25 | Hold the resulting photo review. Frame the **Cloud** source badge with this run’s elapsed ms and actual bytes sent. | The badge now says “Cloud.” Beside it are the time and bytes sent. | — |
| 2:25–2:37 | Show the single diagram below. Highlight the browser first, then the approval arrow to the cloud. Leave the separate consent route visible. | Firebase AI Logic runs Nano in Chrome. In this mode, the raw photo stays here. The warranty model receives the approved card and the exported image. | Firebase AI Logic · Hybrid inference |
| 2:37–2:45 | Keep the diagram. Highlight the Firebase services, then hold the repository URL in large type to the last frame. | Firestore supplies the parts list. The code and demo cases are in the repo. | github.com/zmrlk/hybrid-inspect |

## End card at 2:25

Use one diagram. Keep the repository address underneath throughout the closing shot.

```mermaid
flowchart LR
    B["Chrome laptop<br/>Raw photo + technician note"] --> N["Firebase AI Logic · Gemini Nano<br/>ONLY_ON_DEVICE<br/>Photo check · Privacy grid · Draft card"]
    N --> G["Privacy gate in browser<br/>Mask → export → re-check<br/>Allow-list → preview → approve"]
    G -->|"Approved card + exported image"| W["Firebase AI Logic · Gemini<br/>ONLY_IN_CLOUD<br/>Warranty PDF → citation + repair steps"]
    W <-->|"Function call · parts and stock"| F["Firestore catalogue"]
    B -.->|"No Nano + explicit consent<br/>Photo leaves device"| C["Cloud photo review"]
    S["Firebase Hosting · Anonymous Auth<br/>App Check (reCAPTCHA Enterprise) · Remote Config"]
```

[github.com/zmrlk/hybrid-inspect](https://github.com/zmrlk/hybrid-inspect)

## Recording checklist

- Download Gemini Nano beforehand in the recording profile. Load the app and case-07 before taking Chrome offline. Prepare a second browser without the local model.
- Start with clean demo data. Use only the fictional Halvorn Industrial Pumps images, notes, warranty and catalogue. Clear old cards and approvals.
- Set the recording window to **1440×900**. Hide personal browser tabs and bookmarks, turn notifications off and keep third-party logos out of the frame, including the opening pump shot.
- Reserve the lower edge for subtitles. Rehearse the **2:45** cut with the real interface. Keep measured time and bytes legible even if a wait is trimmed.

## Must be true before recording

| Shot | Acceptance check | One-line fallback |
| --- | --- | --- |
| 0:00–0:20 | Opening footage contains only staged equipment and hands. The inserts show the badge in case-07, blur in case-04 and serial glare in case-05. | If workshop footage is unavailable, open on a staged illustration of the technician beside the pump. |
| 0:20–0:55 | One real offline call returns JSON with the photo check, privacy findings and six card fields. The SDK reports on-device inference, the byte counter reads zero and case-07 blocks approval for personal data. | Use an earlier verified offline take with its original counters; if none exists, defer this shot until a real run succeeds. |
| 0:55–1:20 | Inspect the exported pixels and confirm EXIF/GPS removal using a synthetic metadata-bearing test image. The local re-check uses the export. The preview matches the allow-listed payload. Editing the card, note, image or masks revokes approval before sending. | Use a verified capture of the full gate; if any check fails, stop at the locked state and cut the unverified claim from both narration and subtitles. |
| 1:20–1:40 | Case-03 has its own approval. The cloud run cites clause 1.1 on page 1. Check the exact sentence against the PDF and the displayed citation. | If live service is unavailable, use an earlier verified case-03 cloud recording with its original source badge. |
| 1:40–1:55 | A Firestore function call returns the matching seal kit and the stock count shown on screen. The repair steps come from this run. Filter replacement and Friday’s pressure check come from the technician note. | If the lookup or repair steps are unavailable, hold the verified warranty citation and omit the missing result from voice and subtitles. |
| 1:55–2:00 | Case-10 shows the scorched vane and its own cloud decision, NOT_COVERED under clause 3.3 on page 3. | Use a verified still from this case’s cloud run for the full five seconds. |
| 2:00–2:25 | With Nano unavailable, both choices are visible. Manual entry sends no photo. The cloud path sends the photo only after explicit consent, then shows the SDK-derived Cloud badge and measured ms and bytes. | If cloud review is unavailable, show the manual path with its Manual badge and replace the consent-result narration and subtitles with the observed action. |
| 2:25–2:45 | Match the diagram to the recording build, verify the Firebase product names and open the repo link from a signed-out browser before publishing. | If a service is absent from the build, remove its label and corresponding claim from the end card. |

For every result, preserve the app’s source badge, elapsed milliseconds and bytes sent. Model badges follow the SDK’s `inferenceSource`. Manual entries carry **Manual** and fixture results carry **Demo fixture**. A synthetic input photo can be used in a real model run. If a fallback changes what the viewer sees, revise its spoken line and subtitle together.
