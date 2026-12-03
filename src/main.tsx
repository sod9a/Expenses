import React from 'react';
import ReactDOM from 'react-dom/client';
import { ToastProvider } from '@/context/ToastContext';
import { AuthProvider } from '@/context/AuthContext';
import { FinanceProvider } from '@/context/FinanceContext';
import { App } from '@/App';
import '@/styles/app.css';

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const preventGesture = (e: Event) => {
    e.preventDefault();
  };

  const preventPinchTouch = (e: TouchEvent) => {
    const scale = (e as TouchEvent & { scale?: number }).scale;
    if (e.touches.length > 1 || (typeof scale === 'number' && scale !== 1)) {
      e.preventDefault();
    }
  };

  let lastTouchEnd = 0;
  const preventDoubleTapZoom = (e: TouchEvent) => {
    const now = Date.now();
    const target = e.target as HTMLElement | null;
    const isInteractive = Boolean(
      target && target.closest('button, a, input, select, textarea, label, [role="button"], [role="radio"], [role="option"]')
    );
    if (!isInteractive && now - lastTouchEnd <= 320) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  };

  const opts: AddEventListenerOptions = { passive: false, capture: true };
  window.addEventListener('gesturestart', preventGesture, opts);
  window.addEventListener('gesturechange', preventGesture, opts);
  window.addEventListener('gestureend', preventGesture, opts);
  document.addEventListener('gesturestart', preventGesture, opts);
  document.addEventListener('gesturechange', preventGesture, opts);
  document.addEventListener('gestureend', preventGesture, opts);
  document.addEventListener('touchstart', preventPinchTouch, opts);
  document.addEventListener('touchmove', preventPinchTouch, opts);
  document.addEventListener('touchend', preventDoubleTapZoom, opts);
  document.addEventListener('dblclick', preventGesture, opts);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ToastProvider>
      <AuthProvider>
        <FinanceProvider>
          <App />
        </FinanceProvider>
      </AuthProvider>
    </ToastProvider>
  </React.StrictMode>
);
