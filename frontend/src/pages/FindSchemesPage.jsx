import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Filter, Calendar, ExternalLink } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

export default function FindSchemesPage() {
  const { lang, t } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [state, setState] = useState(searchParams.get('state') || 'All');
  const [category, setCategory] = useState(searchParams.get('category') || 'All');
  const [audience, setAudience] = useState(searchParams.get('audience') || 'All');
  const [benefitType, setBenefitType] = useState(searchParams.get('benefit_type') || 'All');
  const [schemes, setSchemes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSchemes = () => {
    setLoading(true);
    setError('');
    api.listSchemes({ q, state, category, audience, benefit_type: benefitType, lang })
      .then((res) => setSchemes(res.schemes || []))
      .catch((err) => setError(err.message || 'Failed to load schemes.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadSchemes();
  }, [q, state, category, audience, benefitType, lang]);

  const activeFilters = [
    q && { key: 'q', label: `Search: "${q}"`, clear: () => setQ('') },
    state !== 'All' && { key: 'state', label: `State: ${state}`, clear: () => setState('All') },
    category !== 'All' && { key: 'category', label: `Category: ${category}`, clear: () => setCategory('All') },
    audience !== 'All' && { key: 'audience', label: `Audience: ${audience.replace(/_/g, ' ')}`, clear: () => setAudience('All') },
    benefitType !== 'All' && { key: 'benefit', label: `Benefit: ${benefitType}`, clear: () => setBenefitType('All') },
  ].filter(Boolean);

  const clearFilters = () => {
    setQ('');
    setState('All');
    setCategory('All');
    setAudience('All');
    setBenefitType('All');
    setSearchParams({});
  };

  return (
    <div className="container">
      <h1 style={{ marginTop: 0 }}>{t('navFind')}</h1>
      <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
        Browse without signing in. Every scheme shows its official source and last checked date.
      </p>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <div style={{ flex: '1 1 260px', position: 'relative' }}>
            <input
              type="search"
              className="input"
              placeholder={t('searchPlaceholder')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search schemes"
            />
          </div>
          <button type="button" className="btn btn-secondary" onClick={clearFilters}>
            <Filter size={16} /> Clear filters
          </button>
        </div>

        <div className="grid-2" style={{ gap: 12 }}>
          <div>
            <label className="field-label" htmlFor="filter-state">State / Location</label>
            <select id="filter-state" className="select" value={state} onChange={(e) => setState(e.target.value)}>
              <option value="All">All India & States</option>
              <option value="Andhra Pradesh">Andhra Pradesh</option>
              <option value="Arunachal Pradesh">Arunachal Pradesh</option>
              <option value="Assam">Assam</option>
              <option value="Bihar">Bihar</option>
              <option value="Chhattisgarh">Chhattisgarh</option>
              <option value="Goa">Goa</option>
              <option value="Gujarat">Gujarat</option>
              <option value="Haryana">Haryana</option>
              <option value="Himachal Pradesh">Himachal Pradesh</option>
              <option value="Jharkhand">Jharkhand</option>
              <option value="Karnataka">Karnataka</option>
              <option value="Kerala">Kerala</option>
              <option value="Madhya Pradesh">Madhya Pradesh</option>
              <option value="Maharashtra">Maharashtra</option>
              <option value="Manipur">Manipur</option>
              <option value="Meghalaya">Meghalaya</option>
              <option value="Mizoram">Mizoram</option>
              <option value="Nagaland">Nagaland</option>
              <option value="Odisha">Odisha</option>
              <option value="Punjab">Punjab</option>
              <option value="Rajasthan">Rajasthan</option>
              <option value="Sikkim">Sikkim</option>
              <option value="Tamil Nadu">Tamil Nadu</option>
              <option value="Telangana">Telangana</option>
              <option value="Tripura">Tripura</option>
              <option value="Uttar Pradesh">Uttar Pradesh</option>
              <option value="Uttarakhand">Uttarakhand</option>
              <option value="West Bengal">West Bengal</option>
              <option value="Andaman and Nicobar Islands">Andaman and Nicobar Islands (UT)</option>
              <option value="Chandigarh">Chandigarh (UT)</option>
              <option value="Dadra and Nagar Haveli and Daman and Diu">Dadra & Nagar Haveli and Daman & Diu (UT)</option>
              <option value="Delhi">Delhi (NCT)</option>
              <option value="Jammu and Kashmir">Jammu and Kashmir (UT)</option>
              <option value="Ladakh">Ladakh (UT)</option>
              <option value="Lakshadweep">Lakshadweep (UT)</option>
              <option value="Puducherry">Puducherry (UT)</option>
            </select>
          </div>

          <div>
            <label className="field-label" htmlFor="filter-category">Category</label>
            <select id="filter-category" className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="All">All Categories</option>
              <option value="Social Welfare">Social Welfare</option>
              <option value="Agriculture">Agriculture</option>
              <option value="Education">Education</option>
              <option value="Entrepreneurship">Entrepreneurship</option>
              <option value="Healthcare">Healthcare</option>
              <option value="Disability Support">Disability Support</option>
            </select>
          </div>

          <div>
            <label className="field-label" htmlFor="filter-audience">Audience</label>
            <select id="filter-audience" className="select" value={audience} onChange={(e) => setAudience(e.target.value)}>
              <option value="All">All Audiences</option>
              <option value="student">Students</option>
              <option value="farmer">Farmers</option>
              <option value="worker">Workers</option>
              <option value="entrepreneur">Entrepreneurs</option>
              <option value="senior_citizen">Senior Citizens</option>
              <option value="widow">Widows</option>
              <option value="disability">Persons with Disabilities</option>
              <option value="family">Families</option>
            </select>
          </div>

          <div>
            <label className="field-label" htmlFor="filter-benefit">Benefit Type</label>
            <select id="filter-benefit" className="select" value={benefitType} onChange={(e) => setBenefitType(e.target.value)}>
              <option value="All">All Benefit Types</option>
              <option value="Pension">Pension</option>
              <option value="Cash Transfer">Cash Transfer</option>
              <option value="Scholarship">Scholarship</option>
              <option value="Healthcare">Healthcare / Insurance</option>
              <option value="Loan/Support">Loan / Support</option>
            </select>
          </div>
        </div>
      </div>

      {activeFilters.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>Active filters:</span>
          {activeFilters.map((f) => (
            <button key={f.key} type="button" className="badge badge-neutral" style={{ cursor: 'pointer', border: '1px solid var(--border)' }} onClick={f.clear}>
              {f.label} ✕
            </button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="banner banner-error" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span>{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadSchemes}>Retry</button>
        </div>
      )}
      {loading ? (
        <p>Loading schemes...</p>
      ) : schemes.length === 0 ? (
        <div className="card">
          <p style={{ margin: 0 }}>No schemes matched your filters. Try clearing filters or running the guided Eligibility Check.</p>
        </div>
      ) : (
        <div className="grid-2">
          {schemes.map((s) => (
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
                <h2 style={{ fontSize: '1.12rem', marginTop: 0, marginBottom: 6 }}>
                  <Link to={`/schemes/${s.id}`}>{s.name}</Link>
                </h2>
                <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                  <strong>Who it may help:</strong> {(s.audiences || []).join(', ').replace(/_/g, ' ') || s.category} · {s.states.join(', ')}
                </div>
                <p style={{ fontWeight: 600, margin: '0 0 8px' }}>{s.benefit_summary}</p>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                  <span className="badge badge-neutral">{s.category}</span>
                  <span className="badge badge-neutral">{s.benefit_type}</span>
                  {s.is_overdue_review && <span className="badge badge-danger">Needs review</span>}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 6, flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Calendar size={14} /> {t('lastChecked')}: {s.last_checked_date}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <a href={s.official_source_url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                    <ExternalLink size={14} /> Official Source
                  </a>
                  <Link to={`/schemes/${s.id}`} className="btn btn-primary btn-sm">
                    Details
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
