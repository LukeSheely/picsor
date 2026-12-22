import { createRoot } from 'react-dom/client';
import { signIn } from './api.ts';
import { App } from './App.tsx';
import './style.css';

// A used or expired code is fine if an older cookie still works. The wall request decides.
await signIn().catch(() => {});
createRoot(document.getElementById('root')!).render(<App />);
