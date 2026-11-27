<script lang="ts">
  import { onMount } from 'svelte';
  import { dictateLocally, localSpeechStatus, type Dictation } from '../../../ai/note-cleanup/clean';
  import { Button } from '../../../ui';

  let { append }: { append: (text: string) => void } = $props();
  let available = $state(false);
  let recording = $state.raw<Dictation | null>(null);
  let message = $state('');
  let active = false;

  onMount(() => {
    active = true;
    void localSpeechStatus().then(status => { if (active) available = status === 'available'; });
    return () => { active = false; recording?.abort(); };
  });

  async function dictate() {
    if (recording) { recording.stop(); return; }
    message = '';
    try {
      recording = dictateLocally();
      const text = await recording.text;
      if (active && text) append(text);
    } catch {
      message = 'Microphone unavailable. Type your field note.';
    } finally { recording = null; }
  }
</script>

{#if available}
  <div><Button size="touch" variant="secondary" icon="mic" onclick={dictate}>{recording ? 'Finish dictation' : 'Dictate on device'}</Button></div>
{/if}
{#if message}<p role="status">{message}</p>{/if}
