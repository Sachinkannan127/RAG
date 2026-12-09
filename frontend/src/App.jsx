import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  EqualizerLoadingScreen,
  OrbitingLoadingScreen,
  ToastProvider,
  useToast,
} from './components';
import { ChatbotHomePage } from './pages/ChatbotHomePage';
import { ConnectorsPage } from './pages/ConnectorsPage';
import { WelcomePage } from './pages/WelcomePage';
import { checkHealth, listSources } from './services/ragApi';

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
  const [bootReady, setBootReady] = useState(false);
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashExiting, setSplashExiting] = useState(false);
  const [bootProgress, setBootProgress] = useState(0);
  const [showChatLoader, setShowChatLoader] = useState(false);
  const [chatLoaderExiting, setChatLoaderExiting] = useState(false);
  const bootReadyRef = useRef(false);
  const chatTimersRef = useRef([]);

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

  const refreshSources = useCallback(async () => {
    setLoadingSources(true);
    try {
      const ok = await checkHealth();
      setBackendOnline(ok);
      const list = await listSources();
      setSources(list);
    } catch (err) {
      setBackendOnline(false);
      notify({
        variant: 'danger',
        title: 'Backend unreachable',
        description: err.message,
      });
    } finally {
      setLoadingSources(false);
      setBootReady(true);
    }
  }, [notify]);

  useEffect(() => {
    refreshSources();
  }, [refreshSources]);

  useEffect(() => {
    if (!showSplash) return undefined;
    const targetDuration = 2800;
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
    const holdTimer = window.setTimeout(() => setSplashExiting(true), 240);
    return () => window.clearTimeout(holdTimer);
  }, [bootReady, minDelayDone, splashExiting]);

  useEffect(() => {
    if (!splashExiting || !showSplash) return undefined;
    const hideTimer = window.setTimeout(() => setShowSplash(false), 500);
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

  const handleEnterChat = useCallback(() => {
    clearChatTimers();
    setPage('chat');
    setChatLoaderExiting(false);
    setShowChatLoader(true);
    const fadeTimer = window.setTimeout(() => {
      setChatLoaderExiting(true);
    }, 1150);
    const hideTimer = window.setTimeout(() => {
      setShowChatLoader(false);
      setChatLoaderExiting(false);
    }, 1450);
    chatTimersRef.current.push(fadeTimer, hideTimer);
  }, [clearChatTimers]);

  const navigateTo = useCallback((nextPage) => {
    setPage((current) => {
      if (nextPage === 'connectors' && current !== 'connectors') {
        setPrevPage(current);
      }
      return nextPage;
    });
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <>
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
