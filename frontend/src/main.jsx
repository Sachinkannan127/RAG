import React from 'react';
import ReactDOM from 'react-dom/client';
import { ClerkProvider } from '@clerk/react';
import App from './App';
import { CLERK_PUBLISHABLE_KEY } from './components';
import './index.css';

function clerkSpaNavigate(to, replace = false) {
  if (typeof window === 'undefined') return;
  try {
    const nextUrl = new URL(to, window.location.origin);
    if (nextUrl.origin === window.location.origin) {
      const target = `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`;
      if (replace) {
        window.history.replaceState({}, '', target);
      } else {
        window.history.pushState({}, '', target);
      }
      window.dispatchEvent(new PopStateEvent('popstate'));
      return;
    }
  } catch {
    // fallback for unexpected non-URL paths
  }
  window.location.assign(to);
}

const rootEl = (
  <React.StrictMode>
    {CLERK_PUBLISHABLE_KEY ? (
      <ClerkProvider
        publishableKey={CLERK_PUBLISHABLE_KEY}
        afterSignOutUrl="/"
        routerPush={(to) => clerkSpaNavigate(to, false)}
        routerReplace={(to) => clerkSpaNavigate(to, true)}
      >
        <App />
      </ClerkProvider>
    ) : (
      <App />
    )}
  </React.StrictMode>
);

ReactDOM.createRoot(document.getElementById('root')).render(rootEl);

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL || './'}sw.js`;
    navigator.serviceWorker.register(swUrl).catch(() => {});
  });
}
