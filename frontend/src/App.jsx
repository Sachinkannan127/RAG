import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CLERK_PUBLISHABLE_KEY,
  ClerkSessionBridge,
  EqualizerLoadingScreen,
  OrbitingLoadingScreen,
  ToastProvider,
  useToast,
} from './components';
import { ChatbotHomePage } from './pages/ChatbotHomePage';
import { ConnectorsPage } from './pages/ConnectorsPage';
import { WelcomePage } from './pages/WelcomePage';
import {
  getApiBase,
  getOrCreateGuestUserId,
  listSources,
  probeHealth,
  setActiveUserId,
} from './services/ragApi';

function AppShell() {
  const { notify } = useToast();
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    return window.localStorage.getItem('aether-theme') || 'dark';
  });
  const [page, setPage] = useState('welcome');
  const [prevPage, setPrevPage] = useState('welcome');
  const [model, setModel] = useState('Fast');
  const [sources, setSources] = useState([]);
  const [loadingSources, setLoadingSources] = useState(false);
  const [backendOnline, setBackendOnline] = useState(true);
  const [authUser, setAuthUser] = useState(() => {
    const guestId = getOrCreateGuestUserId();
    setActiveUserId(guestId);
    return {
      userId: guestId,
      isSignedIn: false,
      isAuthLoaded: !CLERK_PUBLISHABLE_KEY,
      email: null,
      name: null,
      openSignIn: null,
    };
  });
  const [pendingEnterChat, setPendingEnterChat] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashExiting, setSplashExiting] = useState(false);
  const [bootProgress, setBootProgress] = useState(0);
  const [showChatLoader, setShowChatLoader] = useState(false);
  const [chatLoaderExiting, setChatLoaderExiting] = useState(false);
  const bootReadyRef = useRef(false);
  const chatTimersRef = useRef([]);
  const queuedSignInPromptRef = useRef(false);
  const prevSignedInRef = useRef(false);
  const manualWelcomeRef = useRef(false);

  useEffect(() => {
    bootReadyRef.current = bootReady;
  }, [bootReady]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('aether-theme', theme);
  }, [theme]);

  const retryTimerRef = useRef(null);
  const retryCountRef = useRef(0);
  const notifiedOfflineRef = useRef(false);

  const refreshSources = useCallback(
    async (targetUserId, { isRetry = false } = {}) => {
      const resolvedUser = targetUserId || authUser.userId;
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      setLoadingSources(true);
      try {
        const health = await probeHealth();
        if (!health.ok) {
          throw new Error(
            !getApiBase() &&
              typeof window !== 'undefined' &&
              window.location.hostname.endsWith('.vercel.app')
              ? 'VITE_API_URL is missing in this Vercel deployment'
              : health.error || 'Health check failed'
          );
        }
        setBackendOnline(true);
        retryCountRef.current = 0;
        const wasOffline = notifiedOfflineRef.current;
        notifiedOfflineRef.current = false;
        const list = await listSources(resolvedUser);
        setSources(list);
        if (wasOffline) {
          notify({
            variant: 'success',
            title: 'Backend connected',
            description: 'Render backend finished waking up.',
          });
        }
      } catch (err) {
        setBackendOnline(false);
        if (!isRetry && !notifiedOfflineRef.current) {
          notifiedOfflineRef.current = true;
          notify({
            variant: 'danger',
            title: 'Backend unreachable',
            description: `${err.message}. Retrying connection automatically…`,
          });
        }
        if (retryCountRef.current < 12) {
          retryCountRef.current += 1;
          retryTimerRef.current = window.setTimeout(() => {
            refreshSources(resolvedUser, { isRetry: true });
          }, 5000);
        }
      } finally {
        setLoadingSources(false);
        setBootReady(true);
      }
    },
    [authUser.userId, notify]
  );

  useEffect(() => {
    setSources([]);
    retryCountRef.current = 0;
    refreshSources(authUser.userId);
    return () => {
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [authUser.userId, refreshSources]);

  useEffect(() => {
    if (!showSplash) return undefined;
    const targetDuration = 650;
    const startedAt = performance.now();
    let frameId = 0;

    const tick = (now) => {
      const elapsedMs = now - startedAt;
      const timeFraction = Math.min(1, elapsedMs / targetDuration);
      const eased = 1 - (1 - timeFraction) ** 1.4;
      const ready = bootReadyRef.current;
      const cap = ready ? 100 : 94;
      setBootProgress(Math.min(cap, Math.round(eased * 100)));

      if (elapsedMs >= targetDuration) {
        setMinDelayDone(true);
      }
      if (!(ready && elapsedMs >= targetDuration)) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [showSplash]);

  const dismissSplash = useCallback(() => {
    setBootProgress(100);
    setSplashExiting(true);
  }, []);

  useEffect(() => {
    if (!(bootReady && minDelayDone) || splashExiting) return undefined;
    setBootProgress(100);
    const holdTimer = window.setTimeout(() => setSplashExiting(true), 120);
    return () => window.clearTimeout(holdTimer);
  }, [bootReady, minDelayDone, splashExiting]);

  useEffect(() => {
    if (!splashExiting || !showSplash) return undefined;
    const hideTimer = window.setTimeout(() => setShowSplash(false), 300);
    return () => window.clearTimeout(hideTimer);
  }, [splashExiting, showSplash]);

  const clearChatTimers = useCallback(() => {
    chatTimersRef.current.forEach((id) => window.clearTimeout(id));
    chatTimersRef.current = [];
  }, []);

  useEffect(() => clearChatTimers, [clearChatTimers]);

  const dismissChatLoader = useCallback(() => {
    clearChatTimers();
    setChatLoaderExiting(true);
    const t = window.setTimeout(() => {
      setShowChatLoader(false);
      setChatLoaderExiting(false);
    }, 300);
    chatTimersRef.current.push(t);
  }, [clearChatTimers]);

  const enterChatNow = useCallback(() => {
    clearChatTimers();
    setShowChatLoader(false);
    setChatLoaderExiting(false);
    setPage('chat');
  }, [clearChatTimers]);

  const promptSignInBeforeEntry = useCallback(() => {
    setPendingEnterChat(true);
    if (authUser.isAuthLoaded && authUser.openSignIn) {
      queuedSignInPromptRef.current = false;
      authUser.openSignIn();
    } else {
      queuedSignInPromptRef.current = true;
    }
  }, [authUser]);

  const handleEnterChat = useCallback(() => {
    manualWelcomeRef.current = false;
    if (CLERK_PUBLISHABLE_KEY && !authUser.isSignedIn) {
      promptSignInBeforeEntry();
      return;
    }
    setPendingEnterChat(false);
    queuedSignInPromptRef.current = false;
    enterChatNow();
  }, [authUser.isSignedIn, enterChatNow, promptSignInBeforeEntry]);

  useEffect(() => {
    if (!authUser.isAuthLoaded) return;

    const wasSignedIn = prevSignedInRef.current;
    prevSignedInRef.current = authUser.isSignedIn;

    if (authUser.isSignedIn) {
      const justSignedIn = !wasSignedIn;
      if (pendingEnterChat || justSignedIn) {
        setPendingEnterChat(false);
        queuedSignInPromptRef.current = false;
        manualWelcomeRef.current = false;
        setPage('chat');
      } else if (!manualWelcomeRef.current && page === 'welcome') {
        setPage('chat');
      }
      return;
    }

    if (pendingEnterChat && queuedSignInPromptRef.current && authUser.openSignIn) {
      queuedSignInPromptRef.current = false;
      authUser.openSignIn();
    }

    if (CLERK_PUBLISHABLE_KEY && page !== 'welcome') {
      setPage('welcome');
    }
  }, [pendingEnterChat, authUser, page]);

  const navigateTo = useCallback(
    (nextPage) => {
      if (nextPage === 'welcome') {
        manualWelcomeRef.current = true;
        setPage('welcome');
        return;
      }
      manualWelcomeRef.current = false;
      if (CLERK_PUBLISHABLE_KEY && !authUser.isSignedIn) {
        promptSignInBeforeEntry();
        return;
      }
      setPage((current) => {
        if (nextPage === 'connectors' && current !== 'connectors') {
          setPrevPage(current);
        }
        return nextPage;
      });
    },
    [authUser.isSignedIn, promptSignInBeforeEntry]
  );

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <>
      {CLERK_PUBLISHABLE_KEY && <ClerkSessionBridge onAuthChange={setAuthUser} />}
      {showSplash && (
        <OrbitingLoadingScreen
          progress={bootProgress}
          exiting={splashExiting}
          onSkip={dismissSplash}
        />
      )}
      {showChatLoader && (
        <EqualizerLoadingScreen
          exiting={chatLoaderExiting}
          model={model}
          onSkip={dismissChatLoader}
        />
      )}
      {page === 'connectors' ? (
        <ConnectorsPage theme={theme} onBack={() => setPage(prevPage)} />
      ) : page === 'chat' ? (
        <ChatbotHomePage
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigate={navigateTo}
          model={model}
          onModelChange={setModel}
          sources={sources}
          loadingSources={loadingSources}
          onRefreshSources={refreshSources}
          userId={authUser.userId}
          userName={authUser.name}
        />
      ) : (
        <WelcomePage
          theme={theme}
          onToggleTheme={toggleTheme}
          activeModel={model}
          onModelChange={setModel}
          sourceCount={sources.length}
          backendOnline={backendOnline}
          onEnterChat={handleEnterChat}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
