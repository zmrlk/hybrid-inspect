# AGENTS.md

Hybrid Inspect is a Chrome web app for field service technicians. The technician photographs a device, its nameplate or damage and adds a short note. Gemini Nano runs on the device through Firebase AI Logic (`ONLY_ON_DEVICE`) to check the photo, detect personal data and draft a service card, so the raw photo never leaves the browser. Only after the user masks personal data and approves the card does the cloud model (`ONLY_IN_CLOUD`) resolve warranty coverage, parts and repair steps against a synthetic warranty PDF.

## Directory ownership

| Track | Owner | Directories |
|---|---|---|
| A: contract, local model, privacy | Claude (thread A) | `src/lib/contracts*.ts`, `src/lib/ai/**`, `src/lib/gateway/**`, `src/lib/privacy/**`, `src/dev/**`, `tests/unit/ai/**`, `tests/e2e/**`; owns `package.json`, lockfile, `vite.config.ts`, `tsconfig*.json` |
| B: Firebase and cloud | Claude (thread B) | `src/lib/firebase/**`, `src/lib/cloud/**`, `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`, `remoteconfig.template.json`, `scripts/seed/**`, `tests/rules/**` |
| C: product UI | Claude (thread C) | `src/App.svelte`, `src/main.ts`, `src/features/**`, `src/lib/components/**`, `src/app.css` |
| D: data, masking, offline, copy | Codex | `scripts/demo/**`, `public/demo/**`, `src/lib/redaction/**`, `src/lib/drafts/**`, `public/sw.js`, `docs/**` (except `docs/STANDARD-KODU.md`), `README.md` |

A file outside your track may only get a one-line wiring change, explained in the PR. A new dependency goes through track A (comment in its Jira issue).

The shared contract is `src/lib/contracts.ts`. Changing a name or shape requires a `[KONTRAKT]` comment in Jira epic MOJE-114 first.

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
