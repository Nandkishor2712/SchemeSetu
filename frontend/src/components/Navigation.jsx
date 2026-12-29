import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Home,
  Search,
  CheckCircle2,
  Bookmark,
  HelpCircle,
  User,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export default function Navigation() {
  const { user, lang, setLang, t } = useApp();
  const isAdminOrReviewer = user && (user.role === 'admin' || user.role === 'reviewer');

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand">
            <Sparkles size={22} color="#2dd4bf" />
            <span>{t('appName')}</span>
          </NavLink>

          <nav className="desktop-nav" aria-label="Main navigation">
            {isAdminOrReviewer ? (
              <>
                <NavLink to="/admin">
                  <ShieldCheck size={16} />
                  {t('navAdmin')} Console
                </NavLink>
                <NavLink to="/help">{t('navHelp')}</NavLink>
                <NavLink to="/profile">{t('navProfile')}</NavLink>
              </>
            ) : (
              <>
                <NavLink to="/" end>{t('navHome')}</NavLink>
                <NavLink to="/schemes">{t('navFind')}</NavLink>
                <NavLink to="/check">{t('navCheck')}</NavLink>
                <NavLink to="/matches">{t('navMatches')}</NavLink>
                <NavLink to="/my-schemes">{t('navMySchemes')}</NavLink>
                <NavLink to="/help">{t('navHelp')}</NavLink>
                <NavLink to="/profile">{t('navProfile')}</NavLink>
              </>
            )}
          </nav>

          <div className="header-actions">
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

      <nav className="bottom-nav" aria-label="Mobile bottom navigation">
        {isAdminOrReviewer ? (
          <>
            <NavLink to="/admin">
              <ShieldCheck size={20} />
              <span>{t('navAdmin')}</span>
            </NavLink>
            <NavLink to="/help">
              <HelpCircle size={20} />
              <span>{t('navHelp')}</span>
            </NavLink>
            <NavLink to="/profile">
              <User size={20} />
              <span>{t('navProfile')}</span>
            </NavLink>
          </>
        ) : (
          <>
            <NavLink to="/" end>
              <Home size={20} />
              <span>{t('navHome')}</span>
            </NavLink>
            <NavLink to="/schemes">
              <Search size={20} />
              <span>{t('navFind')}</span>
            </NavLink>
            <NavLink to="/check">
              <CheckCircle2 size={20} />
              <span>{t('navCheck')}</span>
            </NavLink>
            <NavLink to="/my-schemes">
              <Bookmark size={20} />
              <span>{t('navMySchemes')}</span>
            </NavLink>
            <NavLink to="/profile">
              <User size={20} />
              <span>{t('navProfile')}</span>
            </NavLink>
          </>
        )}
      </nav>
    </>
  );
}
