import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Search,
  CheckCircle2,
  Bookmark,
  HelpCircle,
  User,
  ShieldCheck,
  Sparkles,
  Eye,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export default function Navigation() {
  const { user, lang, setLang, t, previewAsUser, setPreviewAsUser } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const hasAdminRole = user && (user.role === 'admin' || user.role === 'reviewer');
  const showAdminLinks = hasAdminRole && !previewAsUser;
  const profileLinkState = !user && location.pathname !== '/profile'
    ? { from: `${location.pathname}${location.search}` }
    : undefined;

  const toggleCitizenPreview = () => {
    const next = !previewAsUser;
    setPreviewAsUser(next);
    if (next && location.pathname.startsWith('/admin')) {
      navigate('/');
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand">
            <Sparkles size={22} color="#2dd4bf" />
            <span>{t('appName')}</span>
          </NavLink>

          <nav className="desktop-nav" aria-label="Main navigation">
            <NavLink to="/" end>{t('navHome')}</NavLink>
            <NavLink to="/schemes">{t('navFind')}</NavLink>
            <NavLink to="/check">{t('navCheck')}</NavLink>
            <NavLink to="/matches">{t('navMatches')}</NavLink>
            <NavLink to="/my-schemes">{t('navMySchemes')}</NavLink>
            <NavLink to="/help">{t('navHelp')}</NavLink>
            <NavLink to="/profile" state={profileLinkState}>{t('navProfile')}</NavLink>
            {showAdminLinks && (
              <NavLink to="/admin">
                <ShieldCheck size={16} />
                {t('navAdmin')} Console
              </NavLink>
            )}
          </nav>

          <div className="header-actions">
            {hasAdminRole && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={toggleCitizenPreview}
                title={previewAsUser ? 'Return to Admin/Reviewer navigation' : 'Preview site as a regular citizen without signing out'}
                style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
              >
                <Eye size={14} />
                {previewAsUser ? 'Exit Preview' : 'Citizen View'}
              </button>
            )}
            <label htmlFor="lang-switcher" className="sr-only" style={{ position: 'absolute', left: -9999 }}>
              Language
            </label>
            <select
              id="lang-switcher"
              className="lang-select"
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label="Select Language"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
              <option value="mr">मराठी</option>
            </select>
          </div>
        </div>
      </header>

      {hasAdminRole && previewAsUser && (
        <div
          role="status"
          style={{
            background: '#fef3c7',
            color: '#78350f',
            borderBottom: '1px solid #f59e0b',
            padding: '8px 16px',
            fontSize: '0.88rem',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>
            <strong>Citizen Preview Mode:</strong> You are viewing SchemeSetu as a regular user ({user.role} controls hidden).
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ minHeight: 30, padding: '2px 10px', fontSize: '0.82rem' }}
            onClick={() => setPreviewAsUser(false)}
          >
            Return to {user.role === 'admin' ? 'Admin' : 'Reviewer'} Mode
          </button>
        </div>
      )}

      <nav className="bottom-nav" aria-label="Mobile bottom navigation">
        <NavLink to="/" end aria-label={t('navHome')}>
          <Home size={19} />
          <span>{t('navHome')}</span>
        </NavLink>
        <NavLink to="/schemes" aria-label={t('navFind')}>
          <Search size={19} />
          <span>Find</span>
        </NavLink>
        <NavLink to="/check" aria-label={t('navCheck')}>
          <CheckCircle2 size={19} />
          <span>Check</span>
        </NavLink>
        <NavLink to="/my-schemes" aria-label={t('navMySchemes')}>
          <Bookmark size={19} />
          <span>Saved</span>
        </NavLink>
        <NavLink to="/profile" state={profileLinkState} aria-label={t('navProfile')}>
          <User size={19} />
          <span>{t('navProfile')}</span>
        </NavLink>
        {showAdminLinks && (
          <NavLink to="/admin" aria-label={`${t('navAdmin')} Console`}>
            <ShieldCheck size={19} />
            <span>{t('navAdmin')}</span>
          </NavLink>
        )}
      </nav>
    </>
  );
}
