// TODO(MOJE-521): migrate existing screen styles. Reduce each count when its screen is updated.
export const screenStyleExceptions: Record<string, Record<string, number>> = {
  "network/_shell/Screen.svelte": { "background": 5, "color": 5, "border-radius": 3 },
  "network/queue/CaseThumbnail.svelte": { "border-radius": 1 },
  "network/queue/Screen.svelte": { "color": 3, "font-family": 2, "background": 1 },
  "public/ui-catalog/UiCatalog.svelte": { "background": 4, "color": 4, "border-radius": 6 },
  "start/Start.svelte": { "color": 3, "border-radius": 1, "background": 4 },
  "tech/_shell/TechShell.svelte": { "background": 2, "color": 1 },
  "tech/capture/Capture.svelte": { "color": 2, "background": 1, "border-radius": 1 },
  // TODO(MOJE-521): MOJE-316 replaces the hidden Choose file input with FilePicker.
  "tech/capture/Photo.svelte": { "border-radius": 1, "background": 1, "color": 1, "hidden-file-input": 1 },
  "tech/close/VisitForm.svelte": { "color": 1 },
  // TODO(MOJE-521): MOJE-302 maintains the directory introduced before the guard.
  "tech/customers/Screen.svelte": { "background": 1, "border-radius": 1, "color": 3 },
  "tech/decision/Decision.svelte": { "color": 3 },
  "tech/decision/StopEvidence.svelte": { "color": 1 },
  "tech/decision/StopHandoff.svelte": { "color": 1, "border-radius": 1 },
  // TODO(MOJE-521): retained while the legacy intake route is supported.
  "tech/legacy-intake/LegacyIntake.svelte": { "background": 1, "color": 2 },
  "tech/mask/CaseMasks.svelte": { "color": 3, "background": 3, "border-radius": 3 },
  "tech/mask/MaskEditor.svelte": { "background": 2, "border-radius": 2, "raw-color": 1 },
  "tech/today/Screen.svelte": { "color": 3, "background": 3, "box-shadow": 1, "border-radius": 2 },
};
