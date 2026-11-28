import './lib/firebase/app';
import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { OFFLINE_DRAFTS } from './lib/drafts';

export default mount(App, { target: document.getElementById('app')! });

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  if (OFFLINE_DRAFTS) navigator.serviceWorker.register('/sw.js');
  // Switching the flag off must also remove a worker installed by an earlier visit.
  else navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => r.unregister()));
}
