<script lang="ts">
  import { onDestroy } from 'svelte';
  import { dictateLocally, localSpeechStatus, type Dictation, type SpeechRecognitionCtor } from '../../../ai/note-cleanup/clean';
  import { Button } from '../../../ui';

  let { append }: { append: (text: string) => void } = $props();
  const supported = Boolean((window as Window & { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition?.available);
  let available = $state(false);
  let checking = $state(false);
  let recording = $state.raw<Dictation | null>(null);
  let finishing = $state(false);
  let message = $state('');
  let active = true;

  onDestroy(() => { active = false; recording?.abort(); });

  async function checkVoice() {
    checking = true;
    message = '';
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      available = devices.some(device => device.kind === 'audioinput') && await localSpeechStatus() === 'available';
      if (!available) message = 'Local dictation is unavailable. Type your field note.';
    } catch {
      message = 'Microphone unavailable. Type your field note.';
    } finally { checking = false; }
  }

  async function dictate() {
    if (recording) {
      finishing = true;
      recording.stop();
      return;
    }
    message = '';
    try {
      recording = dictateLocally();
      const text = await recording.text;
      if (!active) return;
      if (text) append(text);
      else message = 'No speech captured. Try again or type your field note.';
    } catch {
      message = 'Microphone unavailable. Type your field note.';
    } finally { recording = null; finishing = false; }
  }
</script>

{#if available}
  <div><Button size="touch" icon="mic" disabled={finishing} onclick={dictate}>{recording ? 'Finish dictation' : 'Dictate on device'}</Button></div>
{:else if supported}
  <div><Button size="touch" variant="link" disabled={checking} onclick={checkVoice}>Check local dictation</Button></div>
{/if}
{#if message}<p role="status">{message}</p>{/if}
