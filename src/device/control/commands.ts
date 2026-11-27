/**
 * Which device command an approved field action may propose, and at which of its steps. The
 * network knowledge engineer maintains this list next to the device profile; a model never adds to it.
 */
export interface StepCommand {
  actionId: string;
  /** 0-based index into `FieldAction.steps`. */
  step: number;
  key: string;
  value: string;
}

export const STEP_COMMANDS: readonly StepCommand[] = [
  { actionId: 'fa_aw9_clean_hx', step: 3, key: 'fault.reset', value: '1' },
  { actionId: 'fa_aw9_clean_hx', step: 3, key: 'state.mode', value: 'heating' },
];
