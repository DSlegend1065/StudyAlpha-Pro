import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initVersionSync } from './utils/versionSync';

// Initialize multi-device live version sync
initVersionSync();

createRoot(document.getElementById('root')!).render(<App />);

