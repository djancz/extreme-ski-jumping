import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { initLang } from './i18n.ts';
import './index.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Missing #root element');

initLang();
createRoot(rootEl).render(<App />);
