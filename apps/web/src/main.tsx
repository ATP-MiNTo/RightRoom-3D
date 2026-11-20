import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { runDeviceCheck } from './app/deviceCheck';
import { startPwa } from './app/pwa';
import { installTestHooks } from './app/testHooks';
import { startThemeSync } from './app/themeSync';
import './styles.css';

installTestHooks();
runDeviceCheck();
startThemeSync();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
// Offline install: production build only, never in dev or the e2e build (see app/pwa.ts).
void startPwa({ prod: import.meta.env.PROD, e2e: import.meta.env.VITE_E2E });
