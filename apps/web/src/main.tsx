import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installTestHooks } from './app/testHooks';
import { startThemeSync } from './app/themeSync';
import './styles.css';

installTestHooks();
startThemeSync();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
