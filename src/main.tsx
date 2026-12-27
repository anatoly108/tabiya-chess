import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/wdth.css';
import './styles/app.css';
import { App } from './App.tsx';
import { begin } from './phone/begin.ts';
import { Door } from './phone/Door.tsx';
import { PHONE } from './phone/here.ts';
import { PhoneApp } from './phone/PhoneApp.tsx';
import { awaitOffer } from './settings/install.ts';

const root = createRoot(document.getElementById('root')!);

if (PHONE) void begin().then((ready) => ready && root.render(<Door><PhoneApp /></Door>));
else {
  // This window is older than the app on disk, which was rebuilt since. Games in progress are saved.
  addEventListener('vite:preloadError', () => location.reload());
  awaitOffer();
  root.render(<App />);
}
