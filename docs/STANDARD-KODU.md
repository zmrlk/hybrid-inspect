# Code standard

## Comments (KOM)

- **KOM-01** A comment says what the code cannot: contract, constraint, reason, non-obvious behaviour, workaround for an external bug. Try a better name or simpler code first.
- **KOM-02** No work history in comments: no names, dates of conversations, quotes, "NEW" / "fix from…", `@author`, `@version`, changelogs. History goes to commits, PRs, Jira or ADRs.
- **KOM-03** Exceptions: licence and copyright notices, required attributions, citations of standards.
- **KOM-04** No commented-out code.
- **KOM-05** TODO only as `TODO(MOJE-123): what remains and when to remove it`; the issue must exist. No `FIXME`, `HACK`, `XXX`.
- **KOM-06** TSDoc on module boundaries and public API: guarantees, errors, side effects, units, time zone. Do not repeat the signature.
- **KOM-07** Business rules and parameters live in data, not comments.
- **KOM-08** Changing behaviour includes fixing nearby comments; a stale comment is a bug.
- **KOM-09** Do not hand-edit generated code.
- **KOM-10** No secrets or real personal data in comments or examples.

## Language (JEZ)

- **JEZ-01** Identifiers, comments, commits, log keys and test names in English. PR title and description in Polish.
- **JEZ-02** This project's UI and docs are in English (hackathon requirement).

## Check

```sh
python3 ~/Karol/alex/skills/standard-kodu/scripts/sprawdz_komentarze.py --staged
```
