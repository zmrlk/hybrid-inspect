# AGENTS.md

RedactBay is a Chrome web app for field service technicians. The technician photographs a device, its nameplate or damage and adds a short note. Gemini Nano runs on the device through Firebase AI Logic (`ONLY_ON_DEVICE`) to check the photo, detect personal data and draft a service card, so the raw photo never leaves the browser. Only after the user masks personal data and approves the card does the cloud model (`ONLY_IN_CLOUD`) resolve warranty coverage, parts and repair steps against a synthetic warranty PDF.

## Who changes what

Executor threads run on Codex. The program coordinator assigns each executor its directories in the executor's Jira issue (program epic MOJE-114); that assignment is the executor's track.

- A file outside the assigned directories may only get a one-line wiring change, explained in the PR.
- The shared contract (`src/lib/contracts*.ts`, record shapes in `src/domain/records.ts`) and `firestore.rules` change only after a `[KONTRAKT]` comment in MOJE-114 that the coordinator approved.
- A new dependency, `package.json`, the lockfile, `vite.config.ts` and `tsconfig*.json` change only with the coordinator's approval in the Jira issue.

## Rules

- Branch `MOJE-<nr>-description`; the Jira key in every commit (`feat(scope): MOJE-<nr> ...`) and PR title.
- Nothing is pushed to `main`. Karol merges every PR.
- Synthetic data only: no real people, companies, logos or customer data.
- No secrets, API keys or App Check debug tokens in the repo. Local config lives in `.env.local` (see `.env.example`).
- UI text, code, comments and commits in English.
- The AI source badge comes only from the SDK `inferenceSource` (or `manual` / `demo_fixture`), never simulated.
- Code and comment rules: [docs/STANDARD-KODU.md](docs/STANDARD-KODU.md).

## Commands

`npm run dev` · `npm run check` · `npm run test:unit` · `npm run test:e2e` · `npm run build`
