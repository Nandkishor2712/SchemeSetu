import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, ArrowRight, ShieldAlert, CheckCircle, Calendar } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

const POPULAR_CATEGORIES = [
  { id: 'Social Welfare', label: 'Social Welfare & Pensions' },
  { id: 'Agriculture', label: 'Farmers & Agriculture' },
  { id: 'Education', label: 'Students & Scholarships' },
  { id: 'Entrepreneurship', label: 'Small Business & Loans' },
  { id: 'Disability Support', label: 'Disability Support' },
];

export default function HomePage() {
  const { lang, t } = useApp();
  const [query, setQuery] = useState('');
  const [recentSchemes, setRecentSchemes] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    setLoading(true);
    api.listSchemes({ popular: true, lang })
      .then((res) => setRecentSchemes(res.schemes || []))
      .catch(() => setRecentSchemes([]))
      .finally(() => setLoading(false));
  }, [lang]);

  const handleSearch = (e) => {
    e.preventDefault();
    navigate(`/schemes?q=${encodeURIComponent(query)}`);
  };

  return (
    <div className="container">
      <section className="card" style={{ background: '#0f172a', color: '#fff', marginBottom: 20 }}>
        <h1 style={{ marginTop: 0, marginBottom: 8, fontSize: '1.85rem' }}>{t('appName')}</h1>
        <p style={{ color: '#cbd5e1', marginTop: 0, marginBottom: 18 }}>{t('tagline')}</p>

        <form onSubmit={handleSearch} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          <input
            type="search"
            className="input"
            style={{ flex: '1 1 260px', color: '#0f172a' }}
            placeholder={t('searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search schemes"
          />
          <button type="submit" className="btn btn-primary">
            <Search size={18} />
            <span>Search</span>
          </button>
        </form>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link to="/check" className="btn btn-primary" style={{ background: '#14b8a6', color: '#042f2e' }}>
            <span>{t('findSchemesForMe')}</span>
            <ArrowRight size={18} />
          </Link>
          <Link to="/schemes" className="btn btn-secondary">
            {t('browseAll')}
          </Link>
        </div>
      </section>

      <div className="banner banner-info">
        <ShieldAlert size={20} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>{t('guidanceBanner')}</div>
      </div>

      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: '1.25rem', marginBottom: 12 }}>{t('popularCategories')}</h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {POPULAR_CATEGORIES.map((cat) => (
            <Link
              key={cat.id}
              to={`/schemes?category=${encodeURIComponent(cat.id)}`}
              className="btn btn-secondary btn-sm"
            >
              {cat.label}
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2 style={{ fontSize: '1.25rem', marginBottom: 12 }}>{t('recentlyReviewed')}</h2>
        {loading ? (
          <p>Loading schemes...</p>
        ) : (
          <div className="grid-2">
            {recentSchemes.map((s) => (
              <article
                key={s.id}
                className="card scheme-card"
                style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
                onClick={(e) => {
                  if (e.target.closest('a, button')) return;
                  navigate(`/schemes/${s.id}`);
                }}
              >
                <div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span className="badge badge-neutral">{s.category}</span>
                    <span className="badge badge-success">
                      <CheckCircle size={13} />
                      {s.states.join(', ')}
                    </span>
                  </div>
                  <h3 style={{ marginTop: 0, marginBottom: 8, fontSize: '1.1rem' }}>
                    <Link to={`/schemes/${s.id}`}>{s.name}</Link>
                  </h3>
                  <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>{s.summary}</p>
                  <p style={{ fontWeight: 600, marginBottom: 8 }}>{s.benefit_summary}</p>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 8 }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Calendar size={14} /> {t('lastChecked')}: {s.last_checked_date}
                  </span>
                  <Link to={`/schemes/${s.id}`} className="btn btn-secondary btn-sm">
                    View details
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
