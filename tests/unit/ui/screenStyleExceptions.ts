// TODO(MOJE-521): migrate existing screen styles. Reduce each count when its screen is updated.
export const screenStyleExceptions: Record<string, Record<string, number>> = {
  // TODO(MOJE-521): retained while the legacy intake route is supported.
  "tech/legacy-intake/LegacyIntake.svelte": { "background": 1, "color": 2 },
};
