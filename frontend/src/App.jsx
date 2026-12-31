import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { api } from './api';
import Navigation from './components/Navigation';
import CommandPalette from './components/CommandPalette';
import Footer from './components/Footer';
import SplashScreen from './components/SplashScreen';
import HomePage from './pages/HomePage';
import FindSchemesPage from './pages/FindSchemesPage';
import EligibilityCheckPage from './pages/EligibilityCheckPage';
import MatchesPage from './pages/MatchesPage';
import SchemeDetailPage from './pages/SchemeDetailPage';
import MySchemesPage from './pages/MySchemesPage';
import HelpPage from './pages/HelpPage';
import ProfilePage from './pages/ProfilePage';
import AdminPage from './pages/AdminPage';

function withTimeout(promise, ms, msg) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(msg)), ms)),
  ]);
}

function AppShell() {
  const { authLoading, lang } = useApp();
  const [hasBooted, setHasBooted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [completedSteps, setCompletedSteps] = useState(1); // Step 1: App shell mounted
  const [statusText, setStatusText] = useState('Connecting to SchemeSetu...');
  const [isIndeterminate, setIsIndeterminate] = useState(false);
  const [initError, setInitError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [dataReady, setDataReady] = useState(false);
  const [startedAt, setStartedAt] = useState(() => Date.now());

  useEffect(() => {
    if (hasBooted) return;
    let active = true;
    setStartedAt(Date.now());
    setInitError('');
    setDataReady(false);
    setCompletedSteps(1);
    setStatusText('Connecting to SchemeSetu...');
    setIsIndeterminate(false);

    // Show indeterminate shimmer if a network step takes >350ms
    const slowTimer = setTimeout(() => {
      if (active) setIsIndeterminate(true);
    }, 350);

    (async () => {
      try {
        await withTimeout(api.health(), 8000, 'Could not reach SchemeSetu server. Please retry.');
        if (!active) return;
        setCompletedSteps(2);
        setStatusText('Loading scheme catalogue...');

        await withTimeout(
          api.listSchemes({ popular: true, lang }),
          8000,
          'Could not load scheme catalogue. Please retry.'
        );
        if (!active) return;
        setCompletedSteps(3);
        setStatusText('Restoring session...');
        setDataReady(true);
      } catch (err) {
        if (!active) return;
        setIsIndeterminate(false);
        setInitError(err.message || 'Unable to initialize SchemeSetu.');
      } finally {
        clearTimeout(slowTimer);
      }
    })();

    return () => {
      active = false;
      clearTimeout(slowTimer);
    };
  }, [attempt, hasBooted]);

  useEffect(() => {
    if (hasBooted || initError || !dataReady || authLoading) return;
    setCompletedSteps(4);
    setIsIndeterminate(false);
    setStatusText('Ready');

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const minTotalMs = reducedMotion ? 500 : 5000;
    const elapsed = Date.now() - startedAt;
    const holdMs = Math.max(250, minTotalMs - elapsed);
    const fadeMs = reducedMotion ? 0 : 350;

    let t2;
    const t1 = setTimeout(() => {
      setLeaving(true);
      t2 = setTimeout(() => setHasBooted(true), fadeMs);
    }, holdMs);

    return () => {
      clearTimeout(t1);
      if (t2) clearTimeout(t2);
    };
  }, [hasBooted, initError, dataReady, authLoading, startedAt]);

  return (
    <BrowserRouter>
      {!hasBooted && (
        <SplashScreen
          leaving={leaving}
          statusText={statusText}
          completedSteps={completedSteps}
          totalSteps={4}
          isIndeterminate={isIndeterminate}
          error={initError}
          onRetry={() => setAttempt((a) => a + 1)}
        />
      )}
      <Navigation />
      <CommandPalette />
      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/schemes" element={<FindSchemesPage />} />
          <Route path="/schemes/:id" element={<SchemeDetailPage />} />
          <Route path="/check" element={<EligibilityCheckPage />} />
          <Route path="/matches" element={<MatchesPage />} />
          <Route path="/my-schemes" element={<MySchemesPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/admin" element={<AdminPage />} />
        </Routes>
      </main>
      <Footer />
    </BrowserRouter>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
