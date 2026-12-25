import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './styles/app.css';
import { App } from './App.tsx';

// This window is older than the app on disk, which was rebuilt since. Games in progress are saved.
addEventListener('vite:preloadError', () => location.reload());

createRoot(document.getElementById('root')!).render(<App />);
