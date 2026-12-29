import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { api } from './api';
import Navigation from './components/Navigation';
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

function AppShell() {
  const { authLoading } = useApp();
  const [hasBooted, setHasBooted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [apiReady, setApiReady] = useState(false);
  const [initError, setInitError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (hasBooted) return;
    let active = true;
    setInitError('');
    setApiReady(false);

    const startedAt = Date.now();
    const minDisplayMs = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 150 : 650;

    Promise.race([
      api.health(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Server startup timed out. Please retry.')), 6000)
      ),
    ])
      .then(() => {
        if (!active) return;
        setApiReady(true);
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, minDisplayMs - elapsed);
        setTimeout(() => {
          if (!active) return;
          setLeaving(true);
          setTimeout(() => {
            if (active) setHasBooted(true);
          }, 320);
        }, remaining);
      })
      .catch((err) => {
        if (!active) return;
        setInitError(err.message || 'Unable to connect to SchemeSetu.');
      });

    return () => {
      active = false;
    };
  }, [attempt, hasBooted]);

  const completedSteps = (apiReady ? 1 : 0) + (!authLoading ? 1 : 0);
  const statusText = apiReady
    ? authLoading
      ? 'Restoring session...'
      : 'Ready'
    : 'Connecting to SchemeSetu...';

  return (
    <BrowserRouter>
      {!hasBooted && (
        <SplashScreen
          leaving={leaving}
          statusText={statusText}
          completedSteps={completedSteps}
          totalSteps={2}
          error={initError}
          onRetry={() => setAttempt((a) => a + 1)}
        />
      )}
      <Navigation />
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
