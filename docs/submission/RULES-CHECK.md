# Rules check: #BuildHybridAI 2026, Web (Chrome)

Every requirement of the Official Rules that applies to this submission, checked against the code.

- Source: https://firebasehybridaihackathon.devpost.com/rules, read in full on 2026-11-28 (sections 1–23) together with the "Requirements" and "What to Submit" sections of the contest page.
- Code checked: `origin/MOJE-114-next` at `113d1230` (merge of PR #169). Line numbers below refer to that commit.
- Deadline: "ends at 2:00 P.M. PT on Nov 30, 2026" (section 4) = 23:00 CET. Planned submission: Mon 30.11 20:00 CET.
- Status: **met** (evidence in the repository), **gap** (work needed before submission), **Karol** (only Karol can confirm: console, accounts, Devpost form, YouTube). The "To do" column names the Jira issue that owns a gap, or Karol.

This file complements `docs/compliance.md`; where they differ, this file reflects the code at the SHA above.

## Open gaps

| Row | Gap | Where | Owner |
|---|---|---|---|
| 6 | The main technician flow cannot reach a cloud result without Gemini Nano: a manual card has no review, and masking and approval require one | `src/screens/tech/approve/preview.ts:47`, `src/screens/tech/mask/CaseMasks.svelte:110-111`, `src/screens/tech/check/PhotoCheck.svelte:229-232` | MOJE-330 |
| 7 | The flag-free cloud-consent review exists only on the unlinked route `#/tech/legacy-intake`; the in-app text promising it is only visible there | `src/screens/tech/legacy-intake/route.ts:6`, `src/features/about/HowItWorks.svelte:91` | MOJE-330 (same no-Nano path as row 6) |
| 9 | Polish-language design notes and prototype in the public repository; `docs/submission/VIDEO-SCRIPT.md:5` points to frames in `design/gemini/zrzuty/` | `design/gemini/PRZEMYSLENIE.md`, `design/gemini/index.html` | G5 (coordinator decides) |
| 13 | The description has no "built during the submission period" summary and no disclosure of pre-existing work | `docs/submission/DEVPOST.md` (sections at lines 5–51) | MOJE-123 |

## Stage One: what to build (section 6, "What to Create")

| # | Rule (quote) | Status | Evidence | To do |
|---|---|---|---|---|
| 1 | "Build a Gen AI application using Firebase AI Logic along with supported firebase products such as: AppCheck, RemoteConfig, Firestore and Authentication." | met | Firebase JS SDK `13.4.0` (`package.json:19`). App Check `src/lib/firebase/app.ts:50-65`; Remote Config `src/lib/firebase/remote-config.ts:15`; Firestore `src/lib/cloud/tools.ts:72`, `src/data/demo-session/join.ts:16`; Authentication (anonymous) `src/lib/firebase/auth.ts:13-16`. Listed for readers in `README.md:79-88` | — |
| 2 | "Web (Chrome): Integrating with Gemini Nano 4 via Firebase AI Logic; The build must support Web applications or Chrome extensions" | met | On-device model: `getGenerativeModel(..., { mode: InferenceMode.ONLY_ON_DEVICE })` `src/lib/ai/onDevice.ts:46-47`, called with `generateContent` `:63`, response rejected unless `inferenceSource === ON_DEVICE` `:64`. Used at runtime by the photo review `src/lib/ai/local.ts:160-169`, reached from the check screen `src/screens/tech/check/review.ts:43`. Hybrid `PREFER_ON_DEVICE`: `src/ai/queue-triage/triage.ts:141`, `src/ai/reply-draft/reply.ts:202`, `src/ai/device-history/summarize.ts:172` | — |
| 3 | Repository "must demonstrate the use of Firebase AI Logic at runtime in your code — imported and actually called … not just named in the README" | met | Imports of `firebase/ai` and `generateContent` calls: `src/ai/decision/decide.ts:9-11,311,503` (cloud decision with function calling), `src/ai/action-draft/draft.ts:166-167,197`, `src/ai/claim-check/check.ts:158-159,197`, `src/ai/queue-triage/triage.ts:141,146,169`, `src/lib/cloud/review.ts:35-36,81`, `src/lib/cloud/warranty.ts:87,111`. Release build contains the AI Logic code: `npx vite build` → `grep -rl ONLY_ON_DEVICE dist` = 3 files | — |
| 4 | "Firebase AI Logic requires App Check; debug tokens are accepted in submissions." | met in code; enforcement Karol | `startAppCheck()` initializes reCAPTCHA Enterprise on the first cloud call (`src/lib/firebase/app.ts:50-65`), called from `assertCloudConfigured()` (`app.ts:67-72`), which every cloud model factory runs first (`src/ai/decision/decide.ts:501`, `src/ai/claim-check/check.ts:157`, `src/ai/action-draft/draft.ts:165`, `src/ai/queue-triage/triage.ts:130`, `src/lib/cloud/review.ts:34`, `src/lib/cloud/warranty.ts:85`), and directly from Auth and Remote Config (`src/lib/firebase/auth.ts:13`, `src/lib/firebase/remote-config.ts:15`). Debug token only in dev on `localhost` (`app.ts:35-36`); deploy clears it (`package.json:15`). Canary: build with `VITE_APPCHECK_DEBUG_TOKEN=<canary>` → canary in 0 files of `dist`. `startAppCheck` returns `null` without `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY` (`app.ts:52`) | Karol: App Check enforced for AI Logic and Firestore in the Firebase console; release `.env.local` has the reCAPTCHA site key (a cloud request from the hosted app carries `X-Firebase-AppCheck`) |
| 5 | "Must use at least one of the following platforms" / "Select at least one platform which represents your project." | Karol | Web (Chrome) only; `index.html:2` `lang="en"` web app | Karol: select Web (Chrome) in the Devpost form |

## Stage One: functionality and testing (section 6)

| # | Rule (quote) | Status | Evidence | To do |
|---|---|---|---|---|
| 6 | "The Project must be capable of being successfully installed and run consistently on the platform for which it is intended, and must function as depicted in the video and/or expressed in the text description" | gap | Build passes: `npm ci && npx vite build` → `✓ built in 4.31s`. Without Gemini Nano the main flow stops after "Fill card manually" (`src/screens/tech/check/PhotoCheck.svelte:231-232`): masking asks to "Check the original photo before masking it." (`src/screens/tech/mask/CaseMasks.svelte:110-111`) and approval throws "Check the original photo and its masks before approval." (`src/screens/tech/approve/preview.ts:47`). `README.md:21` describes only the manual card, which matches the code | MOJE-330 |
| 7 | "Access should be provided to an Entrant's working Project for judging and testing by providing a link to a website, functioning demo, or a test build." / "available free of charge and without any restriction … until the Judging Period ends" (Dec 16, 2026) | partly met; hosting Karol | Demo link and judge start in `README.md:7-19` (`https://redactbay.web.app`). No login wall: local sandbox owner has every role (`src/app/context.svelte.ts:72-78`); anonymous sign-in in the release build (`package.json:15`, `src/lib/firebase/auth.ts:5`). Without flags a judge reaches a live cloud result in the network queue, one click from Start (`src/screens/start/Start.svelte:126`; `PREFER_ON_DEVICE` with `ONLY_IN_CLOUD` retry `src/ai/queue-triage/triage.ts:141,146,200-205`), and in legacy intake ("Review in the cloud" `src/features/intake/Intake.svelte:453,465` → `resolveWarranty` `:255`), which no screen links to | Code: MOJE-330. Karol: open the hosted URL in a clean Chrome profile without flags, confirm a cloud result, keep hosting and quota live until 16.12.2026 |
| 8 | "Entrants must not include production API keys, live Google Cloud project secrets, confidential commercial data, or personally identifiable information (PII) within their repository, submission form, or testing instructions." | met in repository; form Karol | Tracked env files: only `.env.example`, all values empty (`grep -c '=.+' .env.example` → 0); `.env`, `.env.*`, `.env.local` ignored (`.gitignore:69-71,161`). `git grep -l` for Google API keys (`AIza…`), private keys, GitHub/Slack/AWS tokens → 0 files; `git log --all -G 'AIza…'` → 0 commits. `gitleaks` is not installed on the checking server | Karol: `gitleaks git` on the submitted SHA on the Mac; keep test instructions free of tokens |
| 9 | "The Application must, at a minimum, support English language use. All Submission materials must be in English" | met for the app; gap for the repository | No Polish characters in `src/`, `README.md` or `docs/submission/DEVPOST.md`; `index.html:2` `lang="en"`. Polish text in `design/gemini/PRZEMYSLENIE.md`, `design/gemini/index.html` (also `scripts/publish_confluence.py` and two test files) | G5 (coordinator decides) |

## Stage One: submission materials (section 6, "Submission Requirements")

| # | Rule (quote) | Status | Evidence | To do |
|---|---|---|---|---|
| 10 | "Provide a URL to your code repository … The repository must contain all necessary source code, assets, and instructions required for the project to be functional, detail the value proposition" | met | `README.md`: value proposition `:3`, demo and judge start `:7-19`, on-device model setup `:21`, hybrid architecture `:25-77`, Firebase products `:79-88`, build and test `:90`, license `:114-116` | Small fix (MOJE-123): `README.md:84` cites `src/lib/firebase/app.ts:33-46`; App Check now starts at `app.ts:50-65` |
| 11 | "The repository must be public and open source by including an open source license file. This license should be detectable and visible at the top of the repository page (in the About section). Although Apache is preferred" | met in code; public Karol | `LICENSE` is Apache License 2.0 (`LICENSE:1-3`), `package.json:6` `"license": "Apache-2.0"`. Third-party font under OFL-1.1: `REUSE.toml:3-7`, `LICENSES/OFL-1.1.txt`, `public/fonts/allo/OFL.txt` | Karol: make `zmrlk/hybrid-inspect` public on 30.11 and check that About shows "Apache-2.0" |
| 12 | "Include a text description that should include how you used Firebase AI Logic, a summary of the Project's features and functionality, and a value proposition." | met | `docs/submission/DEVPOST.md`: value proposition and features "What it does" `:9-18`, Firebase AI Logic in four modes `:23`, build details "How we built it" `:20-28` | Karol: paste into the Devpost form |
| 13 | "Projects must be either newly created by the Entrant or … significantly updated after the start of the Hackathon Submission Period" / "must disclose any other pre-existing code" / "Must provide a summary of what you built during the submission period" | met (history); summary gap | First commit `373c4ba` 2026-11-27 15:12 +0100, after the start on Nov 11; every commit is dated 27–28.11, one author. Pre-existing work: open source dependencies (`package.json`) and the OFL font. `docs/submission/DEVPOST.md` has no section on what was built in the period or on pre-existing work | MOJE-123: one paragraph "Built during the contest" with the first-commit date and the disclosure |
| 14 | Video: "shows the Project functioning on the platform", "not … longer than 3 minutes", "uploaded to and made publicly visible on YouTube", "in English or include English subtitles" | Karol | `docs/submission/VIDEO-SCRIPT.md:5`: English narration, cut to 2:50, recorded on the running app with synthetic data; last scene ends at 2:50 (`:17`); the script is a draft until feature freeze (`:1`). `docs/video-script.md` is superseded | Karol and MOJE-161: public YouTube link and real length; the script must not show the no-Nano cloud path until MOJE-330 lands |
| 15 | "A Team must consist of only Eligible Individuals" / eligibility (section 3, incl. "not be a resident of … Italy …") | Karol | — | Karol: confirm eligibility and that every team member is on the Devpost project |

## Content restrictions (section 6, "The submission can not contain"; sections 12, 15)

| # | Rule (quote) | Status | Evidence | To do |
|---|---|---|---|---|
| 16 | "Must not contain any content … that displays any third party advertising, slogan, logo, trademark or otherwise indicates a sponsorship or endorsement" | met in repository; names Karol | Demo brands are fictional and marked so: Halvorn (`public/demo/halvorn/README.md:3`), Brevaro (`public/demo/espresso/README.md:3-4`), Aurel (PDF title "… (fictional)", `public/demo/heat-pump/aw9-service-manual.pdf`), RB-HP-1 (`public/demo/devices/README.md:3`); `README.md:5` states all demo data is fictional. A case-insensitive search for 40 appliance, pump and tech brands in `public/demo`, `scripts/demo`, `src/data`, `firmware` finds only "Google Chrome" in regeneration instructions | Karol: trademark search for "Aurel", "Brevaro" and "Halvorn" (an "Aurel" company exists in electronics) and review of video frames |
| 17 | "Can not contain any content … that violates a third party's publicity, privacy or intellectual property rights." | met | People are initials-only fictional technicians (`src/data/memory/seed/network.ts:3,19,28`, `public/demo/halvorn/pack.json:172`); e-mail only `service@aurel.example` (reserved domain); phone placeholders `+00 …` (`scripts/demo/heat-pump/generate.py:425`, `src/data/memory/seed/visits.ts:69`). Demo images and PDFs are generated by scripts in `scripts/demo/**`; 78 repository images contain no EXIF, GPS, author or copyright markers; PDF metadata holds only fictional titles or "Chromium/Skia" | — |
| 18 | "be your … original work product … solely owned" / "may submit a Submission that includes the use of open source software … provided the Entrant complies with applicable open source licenses" | met | Dependencies under their licenses (`package.json`), font attribution in `REUSE.toml:3-7` and `README.md:116` | — |
| 19 | "Commits pushed to the code repository after the Submission Period ends will not be evaluated" (section 7) | Karol | — | Freeze before 30.11 23:00 CET; record the submitted SHA in `docs/compliance.md` |

## Stage Two: judging criteria (section 8, equal weight, 1–5)

| Criterion (quote) | What the code shows | Risk |
|---|---|---|
| "how effectively does it use Firebase AI Logic hybrid inference" | `ONLY_ON_DEVICE` for raw photo and note (`src/lib/ai/onDevice.ts:47`), `PREFER_ON_DEVICE` with cloud retry (`src/ai/queue-triage/triage.ts:141,146`), `PREFER_IN_CLOUD` with function calling for decisions (`src/ai/decision/decide.ts:503-507`); the source badge comes from `inferenceSource` (`src/lib/ai/onDevice.ts:64`, `src/ai/action-draft/draft.ts:199`) | Judges without Nano see the hybrid split only in the network queue (rows 6, 7) |
| "a complete, coherent product experience, not just a technical proof of concept" | Technician and network screens, one router (`src/app/router.ts:35`) | Main flow dead-ends without Nano (row 6); hidden legacy route (row 7) |
| "a credible, specific case for solving a real problem for a real audience" | Synthetic field-service packs for pumps, espresso machines and heat pumps (`public/demo/**`); problem and audience in `docs/submission/DEVPOST.md:5-18` | — |
| "a creative, non-obvious use of Firebase AI Logic" | On-device model gates what may leave the device; the cloud only gets the approved, masked payload (`README.md:59`) | — |

## How to re-run the checks

```sh
git fetch origin MOJE-114-next && git checkout --detach origin/MOJE-114-next
git ls-files --error-unmatch LICENSE README.md docs/submission/DEVPOST.md
git grep -n -E "firebase/ai|ONLY_ON_DEVICE|ONLY_IN_CLOUD|generateContent|startAppCheck" -- src
git grep -l -E 'AIza[0-9A-Za-z_-]{35}|BEGIN (RSA |EC )?PRIVATE KEY'   # expect no output
git grep -l -I -P '[\x{0104}-\x{017C}]' -- src README.md docs/submission/DEVPOST.md   # expect no output
npm ci && VITE_APPCHECK_DEBUG_TOKEN=canary-0000 npx vite build && ! grep -rl canary-0000 dist
gitleaks git                                                         # on the Mac
```
