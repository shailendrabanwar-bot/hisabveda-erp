import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/Common/ErrorBoundary';
import { UpdateNotificationModal } from './components/Common/UpdateNotificationModal';
import { initEarlyPWAInstallCapture } from './hooks/usePWAInstall';
import './index.css';

initEarlyPWAInstallCapture();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
      <UpdateNotificationModal />
    </ErrorBoundary>
  </StrictMode>,
);
