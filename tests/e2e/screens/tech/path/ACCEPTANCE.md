# WV-7 washer: customer to network reply and payment

The film and the acceptance run follow one path on a Chrome profile without Gemini Nano. Every AI result on it is labelled Manual or Demo fixture. Use the English interface.

## Film and operator script

1. **Customers → Add customer.** Enter the customer name, choose **Use my location** (or **Use demo address**), add the flat number and save.
2. **Add device.** Choose **Demo: use a fictional nameplate photo**. The card shows Velqorvex WV-7 and serial WV7-25-04417 with the Demo fixture label. Save the device.
3. **Photograph fault.** Pick the demo photo “Does not drain, E21, water left in the drum”.
4. **Fill card manually.** Choose **Empty the drum and clean the drain filter**. The decision cites page 14 of the WV-7 service manual. For the STOP take, change the symptom to the leak near the socket with E51: the card stops work and cites page 6.
5. **Review what leaves.** Mask the left grid cell with the phone number, check the masked export, continue to approval, confirm the mask and choose **Approve & send to network**. The approval shows no customer name or address.
6. **Service Network · 1440.** Open the case from the queue, pick the same catalogue action (or STOP) and send the reply.
7. **Technician · Phone 390 → Messages.** The reply with the manual citation is in the thread and on the job.
8. **Job → Add item → Call-out fee → Take payment → Card → Mark paid.** **Customer history** lists the visit with the fault, the network outcome and the payment, e.g. **WV-7 · E21 · Empty the drum and clean the drain filter · Paid · Card · €45.00**.

## Repeat the acceptance run

```sh
PW_PORT=5576 npx playwright test screens/tech/path --workers=1 --retries=0
```

Set `SHOTS=<directory>` to save a screenshot of every step at 390 and 1440 px.
