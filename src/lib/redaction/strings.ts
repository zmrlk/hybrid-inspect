import { defineStrings } from '../i18n/index.svelte';

export const strings = defineStrings({
  en: {
    previewUnavailable: "Preview unavailable",
    displayFailed: "Could not display this image.",
    exportFailed: "Could not export the masked image. Please try again.",
    dragHint: "Drag over personal data to mask it. Dashed areas are suggestions.",
    surfaceLabel: "Image masking surface",
    photoLabel: "Photo to redact",
    applySuggested: "Mask suggested areas",
    undo: "Undo",
    clear: "Clear",
    apply: "Apply mask",
    cancel: "Cancel",
  },
  pl: {
    previewUnavailable: "Podgląd niedostępny",
    displayFailed: "Nie udało się wyświetlić zdjęcia.",
    exportFailed: "Nie udało się wyeksportować zdjęcia z maskami. Spróbuj ponownie.",
    dragHint: "Przeciągnij po danych osobowych, aby je zasłonić. Przerywane linie oznaczają sugerowane obszary.",
    surfaceLabel: "Obszar maskowania zdjęcia",
    photoLabel: "Zdjęcie do zamaskowania",
    applySuggested: "Zasłoń sugerowane obszary",
    undo: "Cofnij",
    clear: "Usuń maski",
    apply: "Zastosuj maskę",
    cancel: "Anuluj",
  },
});
