import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, ArrowRight } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

const QUICK_PAGES = [
  { label: 'Home', path: '/', keywords: 'home start' },
  { label: 'Find Schemes', path: '/schemes', keywords: 'search browse filter' },
  { label: 'Eligibility Check', path: '/check', keywords: 'profile check qualify' },
  { label: 'Matches', path: '/matches', keywords: 'results eligible' },
  { label: 'My Schemes', path: '/my-schemes', keywords: 'saved checklist bookmarks' },
  { label: 'Help & Sources', path: '/help', keywords: 'help support faq' },
  { label: 'Profile & Sign In', path: '/profile', keywords: 'account login otp family' },
];

export default function CommandPalette() {
  const { user, lang, previewAsUser } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [schemes, setSchemes] = useState([]);
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!open || schemes.length > 0) return;
    api.listSchemes({ lang }).then((res) => setSchemes(res.schemes || [])).catch(() => {});
  }, [open, lang]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const pages = [
    ...QUICK_PAGES,
    ...(user && (user.role === 'admin' || user.role === 'reviewer') && !previewAsUser
      ? [{ label: 'Admin Console', path: '/admin', keywords: 'admin review publish audit' }]
      : []),
  ].filter((p) => !q || `${p.label} ${p.keywords}`.toLowerCase().includes(q));

  const matchedSchemes = q
    ? schemes
        .filter((s) => `${s.name} ${s.category} ${(s.states || []).join(' ')}`.toLowerCase().includes(q))
        .slice(0, 6)
    : [];

  const go = (path) => {
    setOpen(false);
    setQuery('');
    navigate(path);
  };

  return (
    <div
      className="cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Command Palette"
      onClick={() => setOpen(false)}
    >
      <div className="cmdk-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cmdk-input-row">
          <Search size={18} color="#64748b" />
          <input
            type="text"
            autoFocus
            className="cmdk-input"
            placeholder="Jump to a page or search schemes... (Esc to close)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(false)} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <div className="cmdk-results">
          {pages.length > 0 && (
            <div className="cmdk-group">
              <div className="cmdk-group-title">Pages</div>
              {pages.map((p) => (
                <button key={p.path} type="button" className="cmdk-item" onClick={() => go(p.path)}>
                  <span>{p.label}</span>
                  <ArrowRight size={14} />
                </button>
              ))}
            </div>
          )}

          {matchedSchemes.length > 0 && (
            <div className="cmdk-group">
              <div className="cmdk-group-title">Schemes</div>
              {matchedSchemes.map((s) => (
                <button key={s.id} type="button" className="cmdk-item" onClick={() => go(`/schemes/${s.id}`)}>
                  <span>{s.name}</span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{s.category}</span>
                </button>
              ))}
            </div>
          )}

          {pages.length === 0 && matchedSchemes.length === 0 && (
            <p style={{ margin: 12, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              No matching pages or schemes.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
