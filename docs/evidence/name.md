# RedactBay name and public links

**2026-11-27, 20:49–20:51 CET.** A signed-out judge could open the Firebase preview and see RedactBay. The two intended submission links below both returned HTTP 404. Public access is pending.

| Entry point | Result |
| --- | --- |
| [Public demo](https://redactbay.web.app/) | HTTP 404. The browser displayed Firebase’s “Site Not Found” page. |
| [Public repository](https://github.com/zmrlk/redactbay) | HTTP 404 when signed out. An authenticated repository lookup also did not resolve this name. |
| [Previous repository URL](https://github.com/zmrlk/hybrid-inspect) | HTTP 404 when signed out, with no redirect. Authenticated GitHub metadata still identified this as the private repository, with an Apache-2.0 license, no homepage URL and a description beginning “Private-first hybrid AI service intake”. |
| [Firebase preview](https://redactbay--moje-267-i6dn9kcu.web.app/) | HTTP 200. The initial HTML title was “Hybrid Inspect”. After JavaScript loaded, the title and main heading were “RedactBay”. Both “Technician” and “Service network” were visible at desktop and phone widths. |
| [Previous demo URL](https://hybrid-inspect-2026.web.app/) | HTTP 200, initial title “Hybrid Inspect”. This host also serves manufacturer documents referenced by the demo data. |

## Application and jury materials

Source checked at `42c24aabb0770e42e507f0458ab211def51d1c00` on `MOJE-114-next`.

- `git grep -in RedactBay -- README.md src` exited 0. The [start screen](../../src/screens/start/Start.svelte) and both role headers contain the name. The root README was absent. The command succeeded on matches under `src`.
- The [HTML title](../../index.html), [legacy intake heading](../../src/screens/tech/legacy-intake/LegacyIntake.svelte) and [About heading](../../src/features/about/HowItWorks.svelte) still say “Hybrid Inspect”.
- The [video script](../video-script.md) uses the previous name in the narration and the previous GitHub address in the end card. The [English captions](../video.en.srt) also use the previous name. The [submission checklist](../compliance.md) lists the previous repository and demo addresses.

## Repeat after the repository rename and public deployment

1. In a signed-out browser, open the public repository and the previous repository URL. Record the response and final URL for each. Both should reach the public RedactBay repository. Follow its homepage and README demo links.
2. Open the public demo directly. Check the initial HTML title, the rendered tab title, the start heading and both role entry points. Check the intake and About headings where linked.
3. Open the links from the submission description and video end card. Record the deployed revision, date, final URLs and results here before releasing the jury materials.
