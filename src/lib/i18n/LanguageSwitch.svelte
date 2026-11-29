<!--
  @component
  Interface language for this device. The choice is stored locally and applies to both roles.
-->
<script lang="ts">
  import SegmentedControl from '../../ui/SegmentedControl.svelte';
  import { LOCALES, locale, setLocale, t } from './index.svelte';
</script>

<SegmentedControl label={t('language.label')} value={locale()} onchange={setLocale}
  options={LOCALES.map((value) => ({ value, label: t(`language.${value}`) }))} />
