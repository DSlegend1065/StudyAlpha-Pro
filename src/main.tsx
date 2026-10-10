import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initVersionSync } from './utils/versionSync';
import { preloadAllCriticalImages } from './utils/imagePreloader';

// Initialize multi-device live version sync
initVersionSync();

// High-speed image pre-caching and memory decoding
preloadAllCriticalImages();

createRoot(document.getElementById('root')!).render(<App />);

