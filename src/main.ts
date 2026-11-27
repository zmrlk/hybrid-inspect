import './lib/firebase/app';
import { mount } from 'svelte';
import './app.css';
import './ui/tokens.css';
import App from './app/App.svelte';

export default mount(App, { target: document.getElementById('app')! });
