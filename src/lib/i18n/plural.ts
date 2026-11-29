/** Plural form for `lang`; `forms` follows the `Intl.PluralRules` categories of that language. */
export function plural(n: number, forms: { one: string; few?: string; many?: string; other: string }, lang: string): string {
  const category = new Intl.PluralRules(lang).select(n) as keyof typeof forms;
  return forms[category] ?? forms.other;
}
