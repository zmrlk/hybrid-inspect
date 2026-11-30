# RedactBay | Shot list

Recording plan for [VIDEO-SCRIPT.md](VIDEO-SCRIPT.md). Record only after the app has been accepted for release.

## Setup

1. **Chrome.** Desktop Chrome with Gemini Nano: `chrome://flags/#prompt-api` and `chrome://flags/#prompt-api-multimodal-input` set to Enabled, then restart. Open `chrome://on-device-internals` once and confirm the model is ready. Use a fresh profile in English with no extensions, bookmarks bar or signed-in account visible.
2. **Two windows.** Window A, technician: 390 px wide (device toolbar or a narrow window). Window B, network desk: 1440 px wide. In B open https://redactbay.web.app → **Open side-by-side demo**. Return to the start screen in that sandbox, choose **Pair second device**, and join from A with the code. Do not add `demo=fixture`: the film needs live sources.
3. **Assets.** Only the synthetic files `public/demo/washer/images/wv-01.png` (E21, legible nameplate, phone slip) and `wv-03.png` (E51, water near the socket). Keep them in a folder whose name gives nothing away.
4. **Screen.** Record one window at a time, 1080p, cursor visible, system notifications off. Never show the real location, the address bar history or another tab.

## Shots

| # | Window | Take | Must be visible | If it fails |
|---|---|---|---|---|
| 1 | none | Still of `wv-01.png`, slow zoom to the phone slip; title **RedactBay** | E21 on the display, the phone slip | none |
| 2 | A | Customers → Add customer → *Ari Sample* → **Use demo address** → **Save customer** | *Demo address: fictional, nothing was looked up.* | Retake; never press **Use my location** on camera |
| 3 | A | **Add device → Add nameplate photo** → `wv-01.png` → wait → **Save device** | *Reading the nameplate on this device…*, then **WV-7**, **WV7-25-04417**, badge **On device** | No Nano: **Demo: use a fictional nameplate photo**, badge **Demo fixture**, fallback line 3 |
| 4 | A | On Ari's washer **Photograph fault** → demo photo *Does not drain, E21* (`wv-01.png`) → Check | Badge **On device** with its time, finding in the left grid cell, drafted card | No Nano: **Fill card manually**, symptom *E21, water left in the drum*, badge **Manual**, fallback line 4 |
| 5 | A | Hold the fault card, tap **Use this fault**; optional **What to check →** | **Empty the drum and clean the drain filter**, *From fault code E21*, **p. 14** and the quote | No suggestion: pick the action from the list; it shows the same page and quote |
| 6 | A | New capture without a customer device → `wv-03.png` with its note → pick **WV-7** if asked | The STOP banner *Do not touch the machine. Switch off the circuit at the breaker and stop work.* | No Nano: fill the card by hand with symptom *E51, tingle from the cabinet, water near the socket* |
| 7 | A | Back to Ari's case → **Review what leaves → Choose grid area → left → Check masked export → Continue to approval** → tick → **Approve & send to network** | Both columns of **What leaves**, no customer name in the approval panel, then Messages | Export check fails: redo the mask on the left cell and check again |
| 8 | B | Queue → the new WV-7 case → reply options → **On-site repair · Empty the drum and clean the drain filter** → **Send reply →** | Masked photo, no customer name, the page 14 quote in the reply, **Reply sent.** | Case missing: reload the queue; check both windows use the same sandbox |
| 9 | A | **Messages**, then the job → **Network case** | *On-site repair · …*, **Velqorvex WV-7 service manual**, page and quote | Reload Messages |
| 10 | none | End card from the script | URL, repository, Apache-2.0, *All brands and people are fictional.* | none |

## Before upload

- Total length 3:00 or less (target 2:55). English voice-over plus the English captions file.
- Every badge seen in the film was on screen during the take.
- No real person, address, phone number, company or logo anywhere in the picture or the audio.
- Upload to YouTube as Public, paste the link into the Devpost form and the top of `DEVPOST.md`.
