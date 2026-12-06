import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
// 8-bit retro font for HUD numbers + hero titles. Latin-only — falls back to
// system font for any CJK character so 「南極大冒險」 stays readable.
import '@fontsource/press-start-2p/400.css';
import './index.css';
import { installAudioUnlock } from './audio/sounds';

// 手機（尤其 iPhone）要在「放開手指」的手勢裡才能解鎖聲音，全域監聽一次即可
installAudioUnlock();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
