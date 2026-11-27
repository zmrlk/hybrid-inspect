# Halvorn HX pack (fictional)

Device pack for the fictional Halvorn HX industrial pumps. All brands, serial numbers, people and contacts are fictional.

| File | Contents |
| --- | --- |
| `warranty.pdf`, `warranty.txt` | Pages 1–4 are the warranty in `../warranty-hx.pdf`, unchanged. Page 5 lists the approved field actions and the stop and shipment clauses. `warranty.txt` is the page-by-page text used to check citations. |
| `pack.json` | Library entry, pack version 1, approved field actions, stop rules (same as `src/rules/stop-rules.json`), technician, devices and warehouse stock (same quantities as `../parts.json`). |
| `cases.json` | Five scenarios with the expected next step, citations, claim, shipment and visit outcome. Photos are the shared demo images in `../images/`. |

Scenarios:

- `halvorn-01`, `halvorn-02`: scorched HX-850 impeller. The stop rule (page 3) clears on-site steps and a complete claim goes out with the impeller returned. The warranty officer decides: thermal overload in 01, a covered casting defect in 02 (page 5, clause 5.4).
- `halvorn-03`: HX-1200 seal leak with the seal kit in the van, fixed on site with the approved action (page 5).
- `halvorn-04`: the same leak with an empty van; the network ships the kit (clause 5.5).
- `halvorn-05`: HX-450 seal leak; page 5 has no approved HX-450 action, so the case escalates.

Regenerate the PDF and text after changing `pack.json`: `node scripts/demo/halvorn/make-pack.mjs` (Node 22, Google Chrome; `CHROME_BIN` overrides the path). `tests/unit/demo/halvorn.test.ts` checks pages, citations and expected decisions.

Fallback if the pack is late for the demo: use `halvorn-01` alone with `contracts/examples/case-3-industrial-pump-stop.json`; the page 3 citation is unchanged.
