import './lib/firebase/app';
import { mount } from 'svelte';
import './app.css';
import './ui/tokens.css';
import App from './app/App.svelte';
import { initializeAppContext } from './app/context.svelte';
import { OFFLINE_DRAFTS } from './lib/drafts';

async function start(target: HTMLElement) {
  const demoId = new URL(location.href).searchParams.get('sandbox');
  if (demoId !== null) {
    const { signInDemoClient } = await import('./data/demo-session/join');
    const { firestoreSandbox } = await import('./app/firestoreSandbox');
    initializeAppContext(await firestoreSandbox(await signInDemoClient(), demoId));
    if (new URLSearchParams(location.search).has('jury')) (await import('./screens/start/jury')).restoreJuryRole();
  }
  return mount(App, { target });
}

const target = document.getElementById('app')!;
export default start(target).catch(() => {
  target.textContent = 'Could not open the service workspace. Check your connection and demo membership.';
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  if (OFFLINE_DRAFTS) navigator.serviceWorker.register('/sw.js');
  // Switching the flag off must also remove a worker installed by an earlier visit.
  else navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => r.unregister()));
}
