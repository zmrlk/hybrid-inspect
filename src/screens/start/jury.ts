import { useApp } from '../../app/context.svelte';
import scenarios from '../../../public/demo/washer/cases.json';

export const juryScenarioId = 'wv-01';
export const isJury = () => new URLSearchParams(location.search).has('jury');

export function restoreJuryRole() {
  const { session } = useApp();
  if (location.hash.startsWith('#/tech/') && session.membership.roleIds.includes('tech_owner')) session.setRole('tech_owner');
}

/** The labelled sample fault photo and note a juror uses instead of a camera at a real washer. */
export async function juryFaultSample(): Promise<{ rawPhoto: Blob; note: string }> {
  const scenario = scenarios.find(item => item.id === juryScenarioId)!;
  const response = await fetch(scenario.file);
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error('Sample photo unavailable.');
  return { rawPhoto: await response.blob(), note: scenario.note };
}
