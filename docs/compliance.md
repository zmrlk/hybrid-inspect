# Contest compliance checklist

Every requirement of the #BuildHybridAI 2026 Official Rules and contest page that applies to this submission, with where it is met and the evidence. Source: https://firebasehybridaihackathon.devpost.com/rules (read in full on 2026-11-27). The final check runs on the commit that is submitted; that SHA is recorded at the bottom.

Status: `done` (evidence linked), `open` (work tracked in Jira), `final` (checked only on the submitted commit).

## Stage One: baseline viability (pass/fail)

| # | Requirement (rules, section 6) | Where it is met | Evidence | Status |
|---|---|---|---|---|
| 1 | Gen AI app built with Firebase AI Logic, imported and actually called at runtime, not only named in the README | `src/lib/ai/` (on-device review), `src/lib/cloud/` (warranty, parts tool) | `plik:linia` of `getGenerativeModel` / `generateContent` calls, added per PR | open (MOJE-117, MOJE-119) |
| 2 | Web (Chrome): Gemini Nano via Firebase AI Logic; on-device when available, cloud when not | `ONLY_ON_DEVICE` review, `ONLY_IN_CLOUD` warranty, consent path for browsers without the model | `docs/evidence/nano-probe.md`, `docs/evidence/local-eval.md`, `docs/evidence/hosting.md` | open (MOJE-147, MOJE-148, MOJE-160) |
| 3 | Firebase App Check enabled (debug tokens accepted) | `src/lib/firebase/app.ts` (reCAPTCHA Enterprise; debug token only in local dev on `localhost`) | PR #3; enforcement on AI Logic and Firestore recorded in MOJE-160 | open |
| 4 | Public GitHub/GitLab repository with all source, assets and instructions needed to run it | `zmrlk/hybrid-inspect` (private until submission day) | repository made public on 30.11 | final (MOJE-124) |
| 5 | Open source license, detectable and visible in the repository About section (Apache preferred) | `LICENSE` (Apache-2.0) | GitHub About shows "Apache-2.0" | final |
| 6 | Repository explains the value proposition and how to run the project | `README.md` | README sections "What it does", "Run locally", "Judge mode" | open (MOJE-123) |
| 7 | Demo video ≤ 3:00, public on YouTube, English or English subtitles, showing the project working on the platform | `docs/submission/VIDEO-SCRIPT.md` (cut 2:55), `docs/submission/video.en.srt` | YouTube link and duration | open (MOJE-161, MOJE-124) |
| 8 | Text description in English: how Firebase AI Logic is used, features, value proposition | `docs/devpost.md` | submission form | open (MOJE-123) |
| 9 | Summary of what was built during the submission period; disclose pre-existing code | `docs/devpost.md` section "Built during the contest" | new repository, first commit 27.11.2026; only standard libraries and templates | open |
| 10 | Application supports at least English | all UI text in English | screenshots in UI PRs | open (MOJE-120, 155–157) |
| 11 | Project available free of charge and without restriction to judges until the end of judging (16.12.2026) | https://hybrid-inspect-2026.web.app, no login wall (anonymous auth) | clean-profile test in `docs/evidence/hosting.md` | open (MOJE-160) |
| 12 | Functions as depicted in the video and the description | video recorded on the submitted commit; claims checked against code | MOJE-123 fact check comment | final |
| 13 | Platform selected: Web/Chrome | Devpost form | submission screenshot | final (MOJE-124) |

## Content restrictions (rules, sections 6 and 13)

| # | Restriction | How it is kept | Status |
|---|---|---|---|
| 14 | No production API keys, live Google Cloud project secrets, confidential commercial data or personal data in the repository, form or testing instructions | config only via `.env.local` (git-ignored); web config is public by design and the browser key is restricted to Firebase APIs; App Check debug token never committed and stripped from production builds; `gitleaks` on every commit and on the final SHA | open (final scan) |
| 15 | No third-party advertising, slogans, logos or trademarks; no endorsement implied | fictional brand "Halvorn Industrial Pumps"; product name checked against an existing industrial trademark ("Fieldgate" rejected); no logos in UI, video or assets | open (final review of video frames) |
| 16 | No violation of publicity, privacy or IP rights | all images, names, phone numbers and addresses synthetic and marked "SYNTHETIC DEMO" (`public/demo/README.md`) | done (PR #2) |
| 17 | Original work owned by the entrant; open source used under its license | dependencies listed in `package.json` under their licenses | final |
| 18 | Commits after the deadline (30.11.2026 14:00 PT = 23:00 CET) are not evaluated | code freeze Sun 20:00, submission Mon 20:00 CET | final |

## Judging criteria (rules, section 8; equal weight, 1–5)

| Criterion | What demonstrates it | Shot in the video |
|---|---|---|
| Technological Implementation | real hybrid split: `ONLY_ON_DEVICE` for raw photo review, `ONLY_IN_CLOUD` for PDF + function calling; source badge from SDK `inferenceSource`; App Check, Firestore rules, Remote Config | 0:20–0:55, 1:20–2:00 |
| Design | one complete intake flow with editable card, masking, payload preview, result screen, honest states for missing model and errors | whole video |
| Potential Impact | a specific audience (small pump service teams) and a specific problem (private photos, unusable photos, warranty decisions) solved end to end on demo data | 0:00–0:20, 1:20–2:00 |
| Quality of the Idea | the on-device model decides whether and with what data the cloud may run; the cloud only sees the approved, masked payload | 0:55–1:20 |

## Final check on the submitted commit

| Item | Value |
|---|---|
| Submitted commit SHA | final |
| `gitleaks git` on full history | final |
| Repository public, About shows the license | final |
| Video URL and duration | final |
| Demo URL opened in a clean Chrome profile without flags | final |
