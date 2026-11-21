import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { runDeviceCheck } from './app/deviceCheck';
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
