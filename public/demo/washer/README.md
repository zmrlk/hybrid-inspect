# Velqorvex WV-7 washing machine pack (fictional)

Velqorvex is a fictional brand; every name, number and contact here is invented.
The photographs in `images/` are generated images; see [../README.md](../README.md) for their origin.
Regenerate the manual and pack with `python3 scripts/demo/washer/generate.py` (Python 3, headless Chrome; set `CHROME_BIN` to override). It also renders illustrated placeholders that replace the photographs; restore them with `git checkout -- public/demo/washer/images`.

- `wv7-service-manual.pdf` and `.txt`: 24-page manual with warranty terms, error codes and "what to check / what to do" pages for E21, E43, leaks and E32.
- `pack.json`: document, pack, six approved field actions, two stop rules (water near live parts, worn bearing) and parts stock.
- `cases.json` and `images/`: wv-01 main path (E21, fix on site), wv-02 blurred nameplate (serial later), wv-03 water near the socket (stop).
- `community.json`: unverified posts from network technicians, searched by `src/ai/community`. They never replace an approved action or a manual quote.
