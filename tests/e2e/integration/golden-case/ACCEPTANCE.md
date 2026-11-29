# WV-7 service visit and network handoff

Use a new Firestore sandbox and two freshly paired browser contexts per take. The network opens the side-by-side demo and pairs the technician with its join code. On the technician device retain the sandbox parameter and add `demo=fixture` for the labelled, deterministic service decision. Use the English interface.

## Film and operator script

1. From Today choose **Add customer**, enter Ari Sample, use the demo address and save. Choose **New job for this customer**, enter Velqorvex WV-7 and report E21 with water left in the drum. Save and add the €45 call-out fee.
2. At the network desk create a work order for serial **WV7-25-04417**, enter the site and symptom, and assign Sam Rivera. Verify **Visit 1 · Planned** and note the work order number.
3. On the original job choose **Take photo**. Load the photo and note from [wv-01](../../../../public/demo/washer/cases.json). On a device without Nano, fill the service card using the model, serial and symptom. In **Review what leaves**, mask the left grid cell containing the phone number. Check the masked export, select the visit by its work order number and confirm the mask.
4. Approve the card. Verify **FA-201 · Empty the drum and clean the drain filter** and the citation from page 14 of the WV-7 service manual. The fixture supplies the decision. The technician performs the photo review.
5. At the network desk open **Cases & claims → All**, search for the serial and open the washer case. Send “Drain filter service confirmed. Run the final drain cycle.” Open **Messages** on the technician device and read that reply on the same case.
6. From **Today** open Ari's job, take the €45 card payment and select **Customer history**. The visit history shows the WV-7, its reported fault and **Paid · Card · €45.00**.

## Repeat the acceptance run

With the project’s local Firebase configuration in place, run from the repository root:

```sh
PW_PORT=5576 VITE_ENABLE_ANON_AUTH=true firebase emulators:exec --only auth,firestore --project carnet-c6be0 \
  'npx playwright test integration/golden-case --workers=1 --repeat-each=3 --retries=0'
```

The three consecutive runs use technician widths 390, 1440 and 390 pixels and a 1440-pixel network desk. Each starts with empty device storage and creates its own seeded sandbox. After payment, reopen C-2288. The gasket warranty clause is on page 4 of the Duo 2 manual. Sam lacks Brevaro service authorization, so the case still requires network review. Reopen C-2290 to verify the missing-evidence decision and the legible-serial clause on page 2 of the Halvorn warranty.
