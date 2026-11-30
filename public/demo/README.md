# RedactBay demo fixtures

The demo uses 22 synthetic 1024×768 photographs: twelve industrial pumps in `images/`, three washers in `washer/images/`, three heat pumps in `heat-pump/images/` and four espresso machine views in `espresso/images/`.
They were generated for this project with an image generation model (OpenAI image generation through Codex, 30 November 2026, MOJE-602). The nameplate, display and note texts were added digitally afterwards.
No real person appears in them. Every brand, model, serial number, name, phone number and address is fictional.
The photographs are part of this repository and are licensed under Apache-2.0 like the rest of it.

Each entry in `cases.json` pairs an image and a technician note with the expected checks and service card. The serial numbers on the nameplates match these entries.

`node scripts/demo/make-images.mjs` (Node 22, Google Chrome; set `CHROME_BIN` to use a different executable) renders the earlier illustrated placeholders for `images/case-*.png`. It replaces the photographs and this README. Restore them with `git checkout -- public/demo/images public/demo/README.md`.
The pack generators `scripts/demo/{washer,heat-pump,espresso}/generate.py` likewise render illustrated placeholders into their `images/` folders; restore the photographs with `git checkout -- public/demo/washer/images public/demo/heat-pump/images public/demo/espresso/images`.
