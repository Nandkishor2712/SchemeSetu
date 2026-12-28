import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import Navigation from './components/Navigation';
import HomePage from './pages/HomePage';
import FindSchemesPage from './pages/FindSchemesPage';
import EligibilityCheckPage from './pages/EligibilityCheckPage';
import MatchesPage from './pages/MatchesPage';
import SchemeDetailPage from './pages/SchemeDetailPage';
import MySchemesPage from './pages/MySchemesPage';
import HelpPage from './pages/HelpPage';
import ProfilePage from './pages/ProfilePage';
import AdminPage from './pages/AdminPage';

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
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
    </AppProvider>
  );
}
