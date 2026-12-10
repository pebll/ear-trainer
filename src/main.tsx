import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import './ui/styles.css';
import { App } from './ui/App';
import { Debug } from './ui/Debug';

if (import.meta.env.PROD) {
  void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));
}

const isDebug = location.pathname.replace(/\/+$/, '') === '/debug';
createRoot(document.getElementById('root')!).render(<StrictMode>{isDebug ? <Debug /> : <App />}</StrictMode>);
