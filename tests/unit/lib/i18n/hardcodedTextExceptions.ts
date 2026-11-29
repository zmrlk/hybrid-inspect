// TODO(MOJE-570): screens still owned by parallel slices and brand or sample data. Lower a count when text moves; never raise it.
export const hardcodedTextExceptions: Record<string, number> = {
  '/src/screens/network/case/Screen.svelte': 23,
  '/src/screens/network/library/Screen.svelte': 14,
  '/src/screens/network/queue/Screen.svelte': 19,
  '/src/screens/public/ui-catalog/UiCatalog.svelte': 12,
  '/src/screens/start/Start.svelte': 2,
  '/src/screens/tech/check/CardEditor.svelte': 2,
  '/src/screens/tech/check/PhotoCheck.svelte': 20,
  '/src/screens/tech/profile/Screen.svelte': 1,
};
