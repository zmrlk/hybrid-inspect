# Rules check: #BuildHybridAI 2026, Web (Chrome)

Every requirement of the Official Rules that applies to this submission, checked against the code.

- Source: https://firebasehybridaihackathon.devpost.com/rules, read in full on 2026-11-28 (sections 1–23) together with the "Requirements" and "What to Submit" sections of the contest page.
- Code checked: `origin/MOJE-114-next` at `47637491471f619ae5c98f527fe5979f350cf319`. Line numbers below refer to that commit.
- Deadline: "ends at 2:00 P.M. PT on Nov 30, 2026" (section 4) = 23:00 CET. Planned submission: Mon 30.11 20:00 CET.
- Status: **met** (evidence in the repository), **gap** (work needed before submission; owner in the last column), **Karol** (only Karol can confirm: console, accounts, Devpost form, YouTube).

This file complements `docs/compliance.md`; where they differ, this file reflects the code at the SHA above.

## Summary of gaps

| # | Gap | Where | Owner |
|---|---|---|---|
| G1 | No `README.md` in the repository: value proposition, how to run, judge instructions are missing | repository root | MOJE-123 |
| G2 | The main technician flow cannot reach a cloud result without Gemini Nano: a manual card has no review, and approval requires one | `src/screens/tech/approve/preview.ts:47`, `src/screens/tech/mask/CaseMasks.svelte:110`, `src/screens/tech/check/PhotoCheck.svelte:228-231` | coordinator assigns (track C) |
| G3 | The flag-free cloud-consent path exists only on the unlinked route `#/tech/legacy-intake`; the in-app text promising it is only visible there | `src/screens/tech/legacy-intake/route.ts:6`, `src/features/about/HowItWorks.svelte:91` | coordinator assigns (track C) |
| G4 | No text description and no "built during the submission period" summary in the repository (`docs/devpost.md` referenced by `docs/compliance.md:18-19` does not exist) | `docs/` | MOJE-123 |
| G5 | Polish-language design notes and prototype in the public repository | `design/gemini/PRZEMYSLENIE.md`, `design/gemini/index.html` | coordinator (move out or translate) |
| G6 | Video script still names the product "Hybrid Inspect" and shows the cloud-consent review as part of "the same app" (2:00–2:25), which today is only on the hidden legacy route (see G3) | `docs/video-script.md:1,21-23` | MOJE-161 |

## Stage One: what to build (section 6, "What to Create")

| # | Rule (quote) | Status | Evidence | To do |
|---|---|---|---|---|
| 1 | "Build a Gen AI application using Firebase AI Logic along with supported firebase products such as: AppCheck, RemoteConfig, Firestore and Authentication." | met | Firebase JS SDK `13.4.0` (`package.json:19`). App Check `src/lib/firebase/app.ts:40-46`; Remote Config `src/lib/firebase/remote-config.ts:15`; Firestore `src/lib/cloud/tools.ts:72`, `src/data/demo-session/join.ts:16`; Authentication (anonymous) `src/lib/firebase/auth.ts:15` | — |
| 2 | "Web (Chrome): Integrating with Gemini Nano 4 via Firebase AI Logic; The build must support Web applications or Chrome extensions" | met | On-device model: `getGenerativeModel(..., { mode: InferenceMode.ONLY_ON_DEVICE })` `src/lib/ai/onDevice.ts:46-47`, called with `generateContent` `src/lib/ai/onDevice.ts:63`, response rejected unless `inferenceSource === ON_DEVICE` `:64`. Used at runtime by the photo review `src/lib/ai/local.ts:160-169`, reached from the check screen `src/screens/tech/check/review.ts:43`. Hybrid `PREFER_ON_DEVICE`: `src/ai/queue-triage/triage.ts:141`, `src/ai/reply-draft/reply.ts:202`, `src/ai/device-history/summarize.ts:172` | — |
| 3 | Repository "must demonstrate the use of Firebase AI Logic at runtime in your code — imported and actually called … not just named in the README" | met | Imports of `firebase/ai` and `generateContent` calls: `src/ai/decision/decide.ts:9-11,311,503` (cloud decision with function calling), `src/ai/action-draft/draft.ts:166-167,197`, `src/ai/claim-check/check.ts:158-159,197`, `src/lib/cloud/review.ts:35-36,81`, `src/lib/cloud/warranty.ts:87,111`. Release build contains the AI Logic code: `npx vite build` → `grep -rl ONLY_ON_DEVICE dist` = 3 files | — |
| 4 | "Firebase AI Logic requires App Check; debug tokens are accepted in submissions." | met in code; enforcement **Karol** | `initializeAppCheck(... ReCaptchaEnterpriseProvider ...)` `src/lib/firebase/app.ts:43-46`; debug token only in dev on `localhost` `src/lib/firebase/app.ts:35-36`; deploy clears it `package.json:15`. Canary test: build with `VITE_APPCHECK_DEBUG_TOKEN=<canary>` → canary found in 0 files of `dist`. `appCheck` is `null` when `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY` is unset (`app.ts:40-42`) | Karol: confirm in the Firebase console that App Check is enforced for AI Logic and Firestore and that the release `.env.local` has the reCAPTCHA site key (a request from the hosted app carries `X-Firebase-AppCheck`) |
| 5 | "Must use at least one of the following platforms" / "Select at least one platform which represents your project." | **Karol** | Web (Chrome) only; `index.html:2` `lang="en"` web app | Karol: select Web (Chrome) in the Devpost form |

## Stage One: functionality and testing (section 6)

| # | Rule (quote) | Status | Evidence | To do |
|---|---|---|---|---|
| 6 | "The Project must be capable of being successfully installed and run consistently on the platform for which it is intended, and must function as depicted in the video and/or expressed in the text description" | gap | Build passes on this SHA: `npm ci && npx vite build` → `✓ built in 3.47s`. Without Gemini Nano the main flow stops after "Fill card manually": approval throws "Check the original photo and its masks before approval." (`src/screens/tech/approve/preview.ts:47`); masking sends the user back (`src/screens/tech/mask/CaseMasks.svelte:110-112`) | G2, G3, G6 |
| 7 | "Access should be provided to an Entrant's working Project for judging and testing by providing a link to a website, functioning demo, or a test build." / "available free of charge and without any restriction … until the Judging Period ends" (Dec 16, 2026) | partly met; **Karol** | No login wall: local sandbox owner has every role `src/app/context.svelte.ts:72-78`; anonymous sign-in enabled in the release build `package.json:15`, `src/lib/firebase/auth.ts:5`. Without flags a judge reaches a live cloud result in the network queue (one click from Start, `src/screens/start/Start.svelte:126`; `PREFER_ON_DEVICE` with `ONLY_IN_CLOUD` retry `src/ai/queue-triage/triage.ts:141,200-205`) and in legacy intake ("Review in the cloud" `src/features/intake/Intake.svelte:453,465` → `resolveWarranty` `:255`) | Karol: open the hosted URL in a clean Chrome profile without flags and confirm a cloud result; keep hosting and quota live until 16.12.2026. Code: G2, G3 |
| 8 | "Entrants must not include production API keys, live Google Cloud project secrets, confidential commercial data, or personally identifiable information (PII) within their repository, submission form, or testing instructions." | met in repository; form **Karol** | Tracked env files: only `.env.example`, all values empty (`grep -c '=.+' .env.example` → 0); `.env`, `.env.*`, `.env.local` ignored (`.gitignore:69-71,161`). `git grep -l` for Google API keys (`AIza…`), private keys, GitHub/Slack/AWS/OpenAI tokens and App Check debug UUIDs → 0 files; `git log --all -G 'AIza…'` → 0 commits. `gitleaks` is not installed on the checking server | Karol: run `gitleaks git` on the submitted SHA on the Mac; keep test instructions free of tokens |
| 9 | "The Application must, at a minimum, support English language use. All Submission materials must be in English" | met for the app; gap for the repository | No Polish characters in `src/` (`git grep -c '[ąćęłńśźż…]' -- src` → none); `index.html:2` `lang="en"`. Polish text in `design/gemini/PRZEMYSLENIE.md`, `design/gemini/index.html` (also `scripts/publish_confluence.py`, two test files) | G5 |

## Stage One: submission materials (section 6, "Submission Requirements")

| # | Rule (quote) | Status | Evidence | To do |
|---|---|---|---|---|
| 10 | "Provide a URL to your code repository … The repository must contain all necessary source code, assets, and instructions required for the project to be functional, detail the value proposition" | gap | `git ls-files | grep -i readme` → only `firmware/rb-hp-1/README.md`, `public/demo/**/README.md`, `src/ui/README.md`; no root `README.md` | G1 (MOJE-123) |
| 11 | "The repository must be public and open source by including an open source license file. This license should be detectable and visible at the top of the repository page (in the About section). Although Apache is preferred" | met in code; public **Karol** | `LICENSE` is Apache License 2.0 (`LICENSE:1-3`), `package.json:6` `"license": "Apache-2.0"`. Third-party font under OFL-1.1: `REUSE.toml:3-7`, `LICENSES/OFL-1.1.txt`, `public/fonts/allo/OFL.txt` | Karol: make `zmrlk/hybrid-inspect` public on 30.11 and check that About shows "Apache-2.0" (MOJE-124) |
| 12 | "Include a text description that should include how you used Firebase AI Logic, a summary of the Project's features and functionality, and a value proposition." | gap | No description in the repository (`docs/devpost.md` missing) | G4 (MOJE-123) |
| 13 | "Projects must be either newly created by the Entrant or … significantly updated after the start of the Hackathon Submission Period" / "must disclose any other pre-existing code" / "Must provide a summary of what you built during the submission period" | met (history); summary gap | First commit `373c4ba` 2026-11-27 15:12 +0100, after the start on Nov 11; 764 commits, all on 27–28.11, one author. Pre-existing work: open source dependencies (`package.json`) and the OFL font | G4: one paragraph "Built during the contest" in the description (MOJE-123) |
| 14 | Video: "shows the Project functioning on the platform", "not … longer than 3 minutes", "uploaded to and made publicly visible on YouTube", "in English or include English subtitles" | **Karol** (MOJE-161) | Script target 2:45, max 3:00 (`docs/video-script.md:3`); English subtitles end at `00:02:45,000` (`docs/video.en.srt`, 31 cues) | Karol: public YouTube link and real length; MOJE-161: G6 |
| 15 | "A Team must consist of only Eligible Individuals" / eligibility (section 3, incl. "not be a resident of … Italy …") | **Karol** | — | Karol: confirm eligibility and that every team member is on the Devpost project |

## Content restrictions (section 6, "The submission can not contain"; sections 12, 15)

| # | Rule (quote) | Status | Evidence | To do |
|---|---|---|---|---|
| 16 | "Must not contain any content … that displays any third party advertising, slogan, logo, trademark or otherwise indicates a sponsorship or endorsement" | met in repository; final frames **Karol** | Demo brands are fictional and marked so: Halvorn (`public/demo/halvorn/README.md:3`), Brevaro (`public/demo/espresso/README.md:3-4`), Aurel (PDF title "… (fictional)", `public/demo/heat-pump/aw9-service-manual.pdf`), RB-HP-1 (`public/demo/devices/README.md:3`). A case-insensitive search for 40 appliance, pump and tech brands in `public/demo`, `scripts/demo`, `src/data`, `firmware` finds only "Google Chrome" in regeneration instructions | Karol: trademark search for "Aurel", "Brevaro" and "Halvorn" (an "Aurel" company exists in electronics) and review of video frames |
| 17 | "Can not contain any content … that violates a third party's publicity, privacy or intellectual property rights." | met | People are initials-only fictional technicians (`src/data/memory/seed/network.ts:3,19,28`, `public/demo/halvorn/pack.json:172`); e-mail only `service@aurel.example` (reserved domain); phone placeholders `+00 …` (`scripts/demo/heat-pump/generate.py:425`, `src/data/memory/seed/visits.ts:69`). 27 images and PDFs are generated by scripts in `scripts/demo/**`; 78 repository images contain no EXIF, GPS, author or copyright markers; PDF metadata holds only fictional titles or "Chromium/Skia" | — |
| 18 | "be your … original work product … solely owned" / "may submit a Submission that includes the use of open source software … provided the Entrant complies with applicable open source licenses" | met | Dependencies under their licenses (`package.json`), font attribution in `REUSE.toml:3-7` | — |
| 19 | "Commits pushed to the code repository after the Submission Period ends will not be evaluated" (section 7) | **Karol** | — | Freeze before 30.11 23:00 CET; record the submitted SHA in `docs/compliance.md` |

## Stage Two: judging criteria (section 8, equal weight, 1–5)

| Criterion (quote) | What the code shows | Risk |
|---|---|---|
| "how effectively does it use Firebase AI Logic hybrid inference" | `ONLY_ON_DEVICE` for raw photo and note (`src/lib/ai/onDevice.ts:47`), `PREFER_ON_DEVICE` with cloud retry (`src/ai/queue-triage/triage.ts:141`), `ONLY_IN_CLOUD`/`PREFER_IN_CLOUD` with function calling for decisions (`src/ai/decision/decide.ts:503-507`); the source badge comes from `inferenceSource` (`src/lib/ai/onDevice.ts:64`, `src/ai/action-draft/draft.ts:199`) | Judges without Nano see the hybrid split only in the network queue (G2, G3) |
| "a complete, coherent product experience, not just a technical proof of concept" | Technician and network screens, one router (`src/app/router.ts:35`) | Main flow dead-ends without Nano (G2); hidden legacy route (G3) |
| "a credible, specific case for solving a real problem for a real audience" | Synthetic field-service packs for pumps, espresso machines and heat pumps (`public/demo/**`) | Needs the README and description (G1, G4) |
| "a creative, non-obvious use of Firebase AI Logic" | On-device model gates what may leave the device; cloud only gets the approved, masked payload | — |

## How to re-run the checks

```sh
git fetch origin MOJE-114-next && git checkout --detach origin/MOJE-114-next
git ls-files --error-unmatch LICENSE README.md                      # G1: README must exist
git grep -n -E "firebase/ai|ONLY_ON_DEVICE|ONLY_IN_CLOUD|generateContent" -- src
git grep -l -E 'AIza[0-9A-Za-z_-]{35}|BEGIN (RSA |EC )?PRIVATE KEY'   # expect no output
git grep -l -I -E '[ąćęłńśźżĄĆĘŁŃŚŹŻ]'                              # expect no output
npm ci && VITE_APPCHECK_DEBUG_TOKEN=canary-0000 npx vite build && ! grep -rl canary-0000 dist
gitleaks git                                                         # on the Mac
```
