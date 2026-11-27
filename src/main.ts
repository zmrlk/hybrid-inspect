import './lib/firebase/app';
import { mount } from 'svelte';
import './app.css';
import './ui/tokens.css';
import App from './app/App.svelte';
import { initializeAppContext } from './app/context.svelte';

async function start(target: HTMLElement) {
  const demoId = new URL(location.href).searchParams.get('sandbox');
  if (demoId !== null) {
    const { signInDemoClient } = await import('./data/demo-session/join');
    const { firestoreSandbox } = await import('./app/firestoreSandbox');
    initializeAppContext(await firestoreSandbox(await signInDemoClient(), demoId));
  }
  return mount(App, { target });
}

const target = document.getElementById('app')!;
export default start(target).catch(() => {
  target.textContent = 'Could not open the service workspace. Check your connection and demo membership.';
});
