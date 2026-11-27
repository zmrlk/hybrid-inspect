# Hybrid Inspect demo fixtures

Twelve 1024×768 synthetic illustrations test pump identification, photo quality, and privacy detection.
Each entry in `cases.json` pairs the image and technician note with the expected checks and service card.
All names, numbers, addresses, and brands in this set are fictional.
Regenerate with Node 22 and Google Chrome: `node scripts/demo/make-images.mjs`.
Set `CHROME_BIN` to use a different Chrome executable.
