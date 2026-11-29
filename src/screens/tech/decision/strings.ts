import { defineStrings } from '../../../lib/i18n/index.svelte';

export const s = defineStrings({
  en: {
    decision: 'Decision',
    caseAccessUnavailable: 'Case access unavailable',
    loadingCases: 'Loading your cases…',
    checkingCaseRules: 'Checking case rules…',
    caseRulesUnavailable: 'Case rules unavailable',
    decisionPending: 'Decision pending',
    backToCase: 'Back to case',
    caseUnavailable: 'Case unavailable',
    backToToday: 'Back to today',
  },
  pl: {
    decision: 'Decyzja',
    caseAccessUnavailable: 'Brak dostępu do sprawy',
    loadingCases: 'Wczytywanie Twoich spraw…',
    checkingCaseRules: 'Sprawdzanie reguł dla sprawy…',
    caseRulesUnavailable: 'Reguły sprawy są niedostępne',
    decisionPending: 'Oczekiwanie na decyzję',
    backToCase: 'Wróć do sprawy',
    caseUnavailable: 'Sprawa niedostępna',
    backToToday: 'Wróć do widoku dnia',
  },
});
