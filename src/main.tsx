import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Drawn by the Simply Love note skin (render/gpu/text.ts loads it).
import '@fontsource/space-grotesk/700.css';
import { App } from './ui/App';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { SettingsProvider } from './ui/SettingsContext';
import './index.css';

// Controllers use the Gamepad API (always on, no prompt) alongside the
// keyboard; see src/input/. There is no raw-HID path today — WebHID is a
// possible future addition (docs/ROADMAP.md).

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <ErrorBoundary>
      <SettingsProvider>
        <App />
      </SettingsProvider>
    </ErrorBoundary>
  </StrictMode>,
);
