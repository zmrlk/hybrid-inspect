import { useApp } from '../../app/context.svelte';

export const juryScenarioId = 'wv-01';
export const isJury = () => new URLSearchParams(location.search).has('jury');

export function restoreJuryRole() {
  const { session } = useApp();
  if (location.hash.startsWith('#/tech/') && session.membership.roleIds.includes('tech_owner')) session.setRole('tech_owner');
}
