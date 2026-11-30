# Rules check: #BuildHybridAI 2026, Web (Chrome)

Every requirement of the Official Rules that applies to this submission, with its evidence in the repository.

- Source: https://firebasehybridaihackathon.devpost.com/rules, read in full on 2026-11-28 and again on 2026-11-30 (quotes from sections 6–8).
- Code checked: `origin/MOJE-114-next` at `310c056` (merge of PR #252). Line numbers below refer to that state.
- Deadline: "ends at 2:00 P.M. PT on Nov 30, 2026" (section 4) = 23:00 CET.
- Status: **met** (evidence in the repository), **at submission** (done in accounts, consoles or forms outside the repository when the entry is sent), **not met** (optional preference).

**Result: 13 met · 7 at submission · 1 not met (optional).**

## Requirements

| # | Rule (quote) | Evidence | Status |
|---|---|---|---|
| 1 | "Build a Gen AI application using Firebase AI Logic along with supported firebase products such as: AppCheck, RemoteConfig, Firestore and Authentication." | Firebase JS SDK 13.4.0 `package.json:19`. App Check `src/lib/firebase/app.ts:50-61`. Remote Config `src/lib/firebase/remote-config.ts:16,20`. Firestore `src/data/demo-session/join.ts:16`, `src/lib/cloud/tools.ts:72`. Anonymous Authentication `src/lib/firebase/auth.ts:5,16` | met |
| 2 | "Web (Chrome): Integrating with Gemini Nano 4 via Firebase AI Logic" | `InferenceMode.ONLY_ON_DEVICE` behind one guard `src/lib/ai/onDevice.ts:42-56`; answers not produced on the device are rejected `:63-69`. Used for the nameplate read `src/lib/ai/prompts/nameplate.ts:88-98` and the photo check | met |
| 3 | The repository "must demonstrate the use of Firebase AI Logic at runtime in your code — imported and actually called" | `ONLY_ON_DEVICE` `src/lib/ai/onDevice.ts:47`; `PREFER_ON_DEVICE` `src/ai/queue-triage/triage.ts:142`, `src/ai/reply-draft/reply.ts:228`; `ONLY_IN_CLOUD` `src/ai/ask-manual/answer.ts:92`, `src/ai/claim-check/check.ts:159`, `src/lib/cloud/warranty.ts:87`; `PREFER_IN_CLOUD` `src/ai/decision/decide.ts:590` | met |
| 4a | "Firebase AI Logic requires App Check; debug tokens are accepted in submissions." (code) | `startAppCheck()` with reCAPTCHA Enterprise `src/lib/firebase/app.ts:50-61`; the debug token is read only in development on `localhost` `:33-37`; the release script clears it `package.json:15` | met |
| 4b | App Check enforcement for Firebase AI Logic | Firebase console setting of the project | at submission |
| 5 | "Select at least one platform which represents your project." | Devpost form: Web (Chrome) | at submission |
| 6 | "must be capable of being successfully installed and run consistently on the platform for which it is intended, and must function as depicted in the video and/or expressed in the text description" | The washer path from customer to network reply and payment, repair and STOP, 390 and 1440 px, English and Polish: `tests/e2e/screens/tech/path/path.spec.ts`, operator steps `tests/e2e/screens/tech/path/ACCEPTANCE.md`. Without Gemini Nano the path runs by hand with the Manual badge `src/screens/tech/check/PhotoCheck.svelte:184-186` | met |
| 7 | "Access should be provided to an Entrant's working Project … free of charge and without any restriction … until the Judging Period ends" / "Include a URL to the Project for judging and testing … A hosted project is highly encouraged." | https://redactbay.web.app (`README.md:11`). No login wall: **Try the demo** opens a private sandbox `src/screens/start/Start.svelte:54-60`; anonymous sign-in in the release build `package.json:15`. The hosted demo is updated from `main` when the entry is sent | at submission |
| 8 | "Entrants must not include production API keys, live Google Cloud project secrets, confidential commercial data, or personally identifiable information (PII) within their repository, submission form, or testing instructions." | `gitleaks git` over the history up to `dc02e97` (576 commits): no leaks. `.env*` ignored `.gitignore:69-70,161`; `.env.example` has no values. Test steps contain no tokens or personal data (`README.md:9-25`) | met |
| 9 | "The Application must, at a minimum, support English language use. All Submission materials must be in English" | `index.html:2` `lang="en"`; English is the default locale `src/lib/i18n/index.svelte.ts:23`; Polish is an optional switch (`src/lib/i18n/pl.ts`). Description, README, video script and captions are in English | met |
| 10 | "Provide a URL to your code repository … must contain all necessary source code, assets, and instructions required for the project to be functional, detail the value proposition" | `README.md`: value proposition `:3`, judge path `:9-25`, run locally `:29`, Chrome with Gemini Nano `:41`, without Nano and without paid Gemini `:48,52`, AI modes `:56`, back office on the device `:67`, privacy `:78`, App Check `:90`, license `:175` | met |
| 11 | "The repository must be public and open source by including an open source license file. This license should be detectable and visible at the top of the repository page (in the About section)." | `LICENSE:1-3` Apache License 2.0, `package.json:6`; GitHub detects `apache-2.0`. The repository is made public when the entry is sent | at submission |
| 12 | "Include a text description that should include how you used Firebase AI Logic, a summary of the Project's features and functionality, and a value proposition." | `docs/submission/DEVPOST.md`: Inspiration `:11`, What it does `:19`, back office on the device `:31`, How we built it (on-device and cloud modes) `:42` | met |
| 13 | "Projects must be either newly created by the Entrant or … significantly updated" / "Must provide a summary of what you built during the submission period" / "must disclose any other pre-existing code" | First commit `373c4ba` on 2026-11-27, inside the contest period. `docs/submission/DEVPOST.md:77` "Built during the contest": open-source libraries, a bundled OFL font, AI coding assistants | met |
| 14 | Video: "not … longer than 3 minutes", "uploaded to and made publicly visible on YouTube", "in English or include English subtitles" | Script of 2:55 in ten shots `docs/submission/VIDEO-SCRIPT.md:3,13-22`, English captions `docs/submission/video.en.srt` (last cue ends at 00:02:55), shot list `docs/submission/SHOT-LIST.md`. Recording, public upload and the link in the form | at submission |
| 15 | "A Team must consist of only Eligible Individuals" / eligibility (section 3) | Declaration and team members on the Devpost project | at submission |
| 16 | "Must not contain any content … that displays any third party advertising, slogan, logo, trademark or otherwise indicates a sponsorship or endorsement" | Fictional brands, marked as such: Velqorvex `public/demo/washer/README.md:1-3`, Halvorn `public/demo/halvorn/README.md:1-3`, Brevaro `public/demo/espresso/README.md:1-3`. A case-insensitive `git grep` for 31 real appliance, HVAC and pump brands finds none. Google Maps and Chrome appear only as service names | met |
| 17 | "Can not contain any content … that violates a third party's publicity, privacy or intellectual property rights." | Synthetic people, `+00 …` phone numbers and example addresses; the 22 demo photographs were generated for this project with an image generation model, show no real person, brand or logo, and are licensed under Apache-2.0 (`public/demo/README.md:3-6`) | met |
| 18 | "original work product … may submit a Submission that includes the use of open source software … provided the Entrant complies with applicable open source licenses" | Dependencies under their licenses (`package.json`); font under OFL-1.1 `REUSE.toml:3-7`, `LICENSES/OFL-1.1.txt` | met |
| 19 | "Commits pushed to the code repository after the Submission Period ends will not be evaluated" (section 7) | The submitted SHA is frozen before 23:00 CET | at submission |
| 20 | "Must use at least one of the following platforms: (multi-platform solution is preferred)" | Web (Chrome) only | not met (optional) |

## Judging criteria (section 8, equal weight, 1–5)

| Criterion (quote) | What the code shows | Evidence |
|---|---|---|
| "how effectively does it use Firebase AI Logic hybrid inference" | Four inference modes, each with a reason: raw material stays on the device, the cloud gets only approved data, and the source badge comes from `inferenceSource` | `src/lib/ai/onDevice.ts:42-69`, `README.md:56` |
| "a complete, coherent product experience, not just a technical proof of concept" | One path from customer to network reply and payment, on the technician's phone and the network desk | `tests/e2e/screens/tech/path/path.spec.ts` |
| "a credible, specific case for solving a real problem for a real audience" | Appliance technicians and a manufacturer's service network; personal data in field photos | `docs/submission/DEVPOST.md:11-17` |
| "a creative, non-obvious use of Firebase AI Logic" | The on-device model decides what may leave the device; models only pick an action from the approved catalogue; a manufacturer STOP rule wins | `src/ai/decision/decide.ts:1-7`, `src/screens/network/case/catalogReplies.ts:48-53` |

## How to re-run the checks

```sh
git fetch origin MOJE-114-next && git checkout --detach origin/MOJE-114-next
git ls-files --error-unmatch LICENSE README.md docs/submission/DEVPOST.md
git grep -n -E "InferenceMode\.(ONLY_ON_DEVICE|ONLY_IN_CLOUD|PREFER_IN_CLOUD|PREFER_ON_DEVICE)" -- src
git grep -l -E 'AIza[0-9A-Za-z_-]{35}|BEGIN (RSA |EC )?PRIVATE KEY'   # expect no output
gitleaks git --redact .                                              # expect "no leaks found"
PW_PORT=5576 npx playwright test screens/tech/path --workers=1 --retries=0
```
