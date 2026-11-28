import example from '../../../contracts/examples/case-3-industrial-pump-stop.json';
import { ClaimCheckSpec, parse, type WarrantyClaim } from '../../domain';
import { runClaimCheck, type ClaimCheckInput } from './check';

const base = (): ClaimCheckInput => ({
  claim: { ...structuredClone(example.WarrantyClaim[0]), check: null, decision: null } as WarrantyClaim,
  device: example.Device[0] as ClaimCheckInput['device'],
  pack: example.DevicePack[0],
  cards: [],
});

// Synthetic cards: an excluded impeller failure and a covered seal leak reported near the deadline.
const CASES: Record<string, () => ClaimCheckInput> = {
  correct_exclusion: () => ({
    ...base(),
    cards: [{ equipment: 'HX-850 pump', serialNumber: 'HX850-26-0186', symptom: 'Sudden loss of flow, burning smell; scorch marks on an impeller vane', workDone: 'Impeller removed and kept on site', nextStep: null, severity: 'HIGH' }],
  }),
  borderline_deadline: () => {
    const input = base();
    input.claim = { ...input.claim, failureAt: '2026-11-25T08:00:00Z', reportedAt: '2026-11-27T05:00:00Z', failedPartKept: { partNumber: 'HX-SEAL-850', keptAt: 'van' } };
    input.cards = [{ equipment: 'HX-850 pump', serialNumber: 'HX850-26-0186', symptom: 'Mechanical seal leaking at the shaft', workDone: 'Seal kit replaced, old seal kept', nextStep: null, severity: 'MEDIUM' }];
    return input;
  },
};

const out = document.getElementById('result') as HTMLPreElement;
document.getElementById('run')!.addEventListener('click', async () => {
  out.dataset.state = 'running';
  const rows = [];
  for (const [name, make] of Object.entries(CASES)) {
    try {
      const { check, notes } = await runClaimCheck(make());
      parse(ClaimCheckSpec, check);
      rows.push({ name, valid: true, check, notes });
    } catch (e) {
      rows.push({ name, valid: false, error: String(e), raw: (e as { raw?: unknown }).raw });
    }
  }
  out.textContent = JSON.stringify(rows, null, 1);
  out.dataset.state = 'done';
});
