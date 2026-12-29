import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, HelpCircle, XCircle, AlertTriangle, Bookmark, ExternalLink } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

export default function MatchesPage() {
  const { lang, t, profileAnswers, skippedFields, user, guestSavedIds, setGuestSavedIds } = useApp();
  const navigate = useNavigate();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savedMap, setSavedMap] = useState({});
  const [showNeedsInfo, setShowNeedsInfo] = useState(false);

  useEffect(() => {
    setLoading(true);
    api.evaluateProfile(profileAnswers, skippedFields, lang)
      .then((res) => setMatches(res.matches || []))
      .finally(() => setLoading(false));
  }, [profileAnswers, skippedFields, lang]);

  useEffect(() => {
    if (user) {
      api.listMySchemes(lang)
        .then((res) => {
          const map = {};
          (res.saved_schemes || []).forEach((item) => { map[item.scheme_id] = true; });
          setSavedMap(map);
        })
        .catch(() => {});
    }
  }, [user, lang]);

  const handleSave = async (schemeId) => {
    if (user) {
      await api.saveScheme({ scheme_id: schemeId, status: 'Interested' });
      setSavedMap((prev) => ({ ...prev, [schemeId]: true }));
    } else {
      setGuestSavedIds((prev) => [...new Set([...prev, schemeId])]);
    }
  };

  const renderStatusBadge = (status) => {
    if (status === 'may_be_eligible') {
      return <span className="badge badge-success"><CheckCircle2 size={14} /> {t('mayBeEligible')}</span>;
    }
    if (status === 'needs_more_info') {
      return <span className="badge badge-warning"><HelpCircle size={14} /> {t('needsMoreInfo')}</span>;
    }
    return <span className="badge badge-neutral"><XCircle size={14} /> {t('unlikelyMatch')}</span>;
  };

  const eligibleMatches = matches.filter((m) => m.evaluation?.guidance_status === 'may_be_eligible');
  const needsInfoMatches = matches.filter((m) => m.evaluation?.guidance_status === 'needs_more_info');
  const visibleMatches = showNeedsInfo ? [...eligibleMatches, ...needsInfoMatches] : eligibleMatches;

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>{t('navMatches')} ({eligibleMatches.length})</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {needsInfoMatches.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowNeedsInfo(!showNeedsInfo)}
            >
              {showNeedsInfo ? 'Hide incomplete matches' : `Show needing more info (${needsInfoMatches.length})`}
            </button>
          )}
          <Link to="/check" state={{ edit: true }} className="btn btn-secondary btn-sm">Edit my answers</Link>
        </div>
      </div>

      <div className="banner banner-warning">
        <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>{t('guidanceBanner')}</div>
      </div>

      {loading ? (
        <p>Evaluating schemes against your answers...</p>
      ) : visibleMatches.length === 0 ? (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>No eligible schemes matched all of your current answers.</h2>
          <p style={{ color: 'var(--text-muted)' }}>
            Try updating your answers, or browse all schemes directly.
            {needsInfoMatches.length > 0 && ` (${needsInfoMatches.length} scheme(s) need more info because one or more questions were skipped or marked "I'm not sure".)`}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/check" state={{ edit: true }} className="btn btn-primary btn-sm">Edit my answers</Link>
            {needsInfoMatches.length > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowNeedsInfo(true)}>
                Show needing more info ({needsInfoMatches.length})
              </button>
            )}
            <Link to="/schemes" className="btn btn-secondary btn-sm">{t('browseAll')}</Link>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {visibleMatches.map((s) => {
            const ev = s.evaluation;
            const isSaved = user ? savedMap[s.id] : guestSavedIds.includes(s.id);
            return (
              <article
                key={s.id}
                className="card scheme-card"
                onClick={(e) => {
                  if (e.target.closest('a, button')) return;
                  navigate(`/schemes/${s.id}`);
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                      {renderStatusBadge(ev.guidance_status)}
                      <span className="badge badge-neutral">{s.category}</span>
                      <span className="badge badge-neutral">{s.states.join(', ')}</span>
                    </div>
                    <h2 style={{ margin: '4px 0', fontSize: '1.2rem' }}>
                      <Link to={`/schemes/${s.id}`}>{s.name}</Link>
                    </h2>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${isSaved ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => handleSave(s.id)}
                    >
                      <Bookmark size={15} /> {isSaved ? t('saved') : t('saveToMySchemes')}
                    </button>
                  </div>
                </div>

                <p style={{ marginTop: 6, marginBottom: 8 }}>{s.summary}</p>
                <p style={{ fontWeight: 600, marginBottom: 12 }}>Benefit: {s.benefit_summary}</p>

                <div style={{ background: 'var(--surface-alt)', padding: 12, borderRadius: 10, marginBottom: 12 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6, fontSize: '0.92rem' }}>{t('whyMatched')}:</div>
                  <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {ev.explanations.map((ex, idx) => (
                      <li key={idx} style={{ fontSize: '0.92rem' }}>
                        {ex.status === 'met' && '✓ '}
                        {ex.status === 'not_met' && '✗ '}
                        {ex.status === 'unknown' && '? (Needs answer) '}
                        {ex.label}
                      </li>
                    ))}
                  </ul>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    {t('lastChecked')}: {s.last_checked_date} · Source: {s.official_source_url}
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <a href={s.official_apply_url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                      <ExternalLink size={14} /> Official site
                    </a>
                    <Link to={`/schemes/${s.id}`} className="btn btn-primary btn-sm">
                      Checklist & Steps
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
