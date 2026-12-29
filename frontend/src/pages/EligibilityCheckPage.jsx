import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bookmark,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Info,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Tag,
  User,
  Users,
  Volume2,
  Wallet,
} from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

const FIELD_ICONS = {
  is_indian: ShieldCheck,
  state: MapPin,
  age_group: User,
  annual_income_band: Wallet,
  gender: User,
  occupation: Briefcase,
  category: Tag,
  is_widow: Users,
  has_disability: Info,
  owns_land: MapPin,
};

const SENSITIVE_FIELDS = new Set(['annual_income_band', 'is_widow', 'has_disability', 'category']);

export default function EligibilityCheckPage() {
  const {
    lang,
    t,
    profileAnswers,
    setProfileAnswers,
    skippedFields,
    setSkippedFields,
    setHasCompletedCheck,
    familyProfiles,
    activeProfileId,
    switchFamilyProfile,
    user,
    guestSavedIds,
    setGuestSavedIds,
  } = useApp();

  const [questions, setQuestions] = useState([]);
  const [matches, setMatches] = useState([]);
  const [matchSummary, setMatchSummary] = useState(null);
  const [showResults, setShowResults] = useState(false);
  const [resultTab, setResultTab] = useState('eligible');
  const [savedMap, setSavedMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [expandedWhy, setExpandedWhy] = useState({});
  const evalSeqRef = useRef(0);
  const resultsRef = useRef(null);
  const navigate = useNavigate();

  const runEvaluate = async (answers, skipped, silent = false) => {
    const seq = ++evalSeqRef.current;
    if (!silent) setEvaluating(true);
    try {
      const res = await api.evaluateProfile(answers, skipped, lang);
      if (seq !== evalSeqRef.current) return;
      const nextQuestions = res.applicable_questions || [];
      const cleanProfile = res.pruned_profile || answers;
      const cleanSkipped = res.pruned_skipped || skipped;
      const nextMatches = res.matches || [];

      setQuestions(nextQuestions);
      setMatches(nextMatches);
      setProfileAnswers(cleanProfile);
      setSkippedFields(cleanSkipped);
      setMatchSummary({
        mayQualify: nextMatches.filter((m) => m.evaluation?.guidance_status === 'may_be_eligible').length,
        needsMoreInfo: nextMatches.filter((m) => m.evaluation?.guidance_status === 'needs_more_info').length,
      });

      if (user) {
        api.updateProfile({ profile_data: cleanProfile }).catch(() => {});
      }
      setLoadError('');
    } catch (err) {
      if (seq !== evalSeqRef.current) return;
      if (silent) {
        setLoadError(err.message || 'Unable to load eligibility rules. Please check that the backend is running.');
      }
    } finally {
      if (seq === evalSeqRef.current) {
        setLoading(false);
        setEvaluating(false);
      }
    }
  };

  useEffect(() => {
    runEvaluate(profileAnswers, skippedFields, true);
    if (Object.keys(profileAnswers).length > 0) {
      setShowResults(true);
    }
  }, [lang]);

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

  const handleFieldChange = (field, rawValue) => {
    let nextAnswers = { ...profileAnswers };
    let nextSkipped = skippedFields.filter((f) => f !== field);

    if (rawValue === '__skip__') {
      delete nextAnswers[field];
      nextSkipped = [...nextSkipped, field];
    } else if (rawValue === '') {
      delete nextAnswers[field];
    } else {
      nextAnswers[field] = rawValue;
    }

    setProfileAnswers(nextAnswers);
    setSkippedFields(nextSkipped);
    runEvaluate(nextAnswers, nextSkipped, false);
  };

  const handleReset = () => {
    setExpandedWhy({});
    setHasCompletedCheck(false);
    setShowResults(false);
    setProfileAnswers({});
    setSkippedFields([]);
    runEvaluate({}, [], false);
  };

  const handleFindSchemes = (e) => {
    e.preventDefault();
    setHasCompletedCheck(true);
    setShowResults(true);
    setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const speakIntro = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const text = 'Citizen profile. Enter details as per your current situation. Leave any field as I am not sure if unknown. This tool provides guidance only.';
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  if (loading) {
    return (
      <div className="elig-page">
        <div className="elig-card" style={{ textAlign: 'center' }}>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>Loading eligibility profile...</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="elig-page">
        <div className="elig-card" style={{ maxWidth: 640 }}>
          <div className="banner banner-error">{loadError}</div>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  const hasAnyInput = Object.keys(profileAnswers).length > 0 || skippedFields.length > 0;
  const selectedRegion = profileAnswers.state && profileAnswers.state !== 'unsure'
    ? profileAnswers.state
    : 'All India';
  const matchCountLabel = hasAnyInput && matchSummary
    ? `${matchSummary.mayQualify} likely · ${matchSummary.needsMoreInfo} more info`
    : '—';

  return (
    <div className="elig-page">
      <section className="elig-hero">
        <div className="elig-eyebrow">
          <Info size={14} />
          <span>Fast eligibility matching · Guidance only · Official links</span>
        </div>

        <h1 className="elig-title">
          Find Government Schemes You May Be Eligible For
        </h1>
        <p className="elig-subtitle">
          Enter your details below. We&apos;ll show the schemes that may match your profile and the documents you may need.
        </p>

        <div className="elig-meta-pills">
          <div className="elig-meta-pill">
            <span>Matches</span>
            <strong>{evaluating ? 'Updating...' : matchCountLabel}</strong>
          </div>
          <div className="elig-meta-pill">
            <span>Region</span>
            <strong>{selectedRegion}</strong>
          </div>
          <div className="elig-meta-pill">
            <Users size={14} color="var(--primary)" />
            <label htmlFor="elig-profile-switch">Profile:</label>
            <select
              id="elig-profile-switch"
              className="elig-profile-select"
              value={activeProfileId}
              onChange={(e) => {
                const nextId = e.target.value;
                switchFamilyProfile(nextId);
                const target = familyProfiles.find((fp) => fp.id === nextId);
                runEvaluate(target?.answers || {}, target?.skipped || [], false);
              }}
            >
              {familyProfiles.map((fp) => (
                <option key={fp.id} value={fp.id}>{fp.label}</option>
              ))}
            </select>
            <Link to="/profile" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Manage</Link>
          </div>
        </div>
      </section>

      <form className="elig-card" onSubmit={handleFindSchemes}>
        <div className="elig-card-header">
          <div>
            <h2 className="elig-card-title">Citizen profile</h2>
            <p className="elig-card-subtitle">
              Enter details as per your current situation. This tool guides you to schemes by published eligibility rules.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={speakIntro} title={t('readAloud')}>
            <Volume2 size={15} /> {t('readAloud')}
          </button>
        </div>

        <div className="elig-grid">
          {questions.map((q) => {
            const Icon = FIELD_ICONS[q.field] || Info;
            const isSensitive = SENSITIVE_FIELDS.has(q.field);
            const currentVal = skippedFields.includes(q.field)
              ? '__skip__'
              : (profileAnswers[q.field] || '');
            const labelText = q.label?.[lang] || q.label?.en;
            const helperText = q.helper?.[lang] || q.helper?.en;

            return (
              <div key={q.field} className="elig-field">
                <div className="elig-field-label-row">
                  <label htmlFor={`field-${q.field}`} className="elig-field-label">
                    {labelText}
                  </label>
                  {isSensitive && (
                    <button
                      type="button"
                      className="elig-why-btn"
                      onClick={() => setExpandedWhy((prev) => ({ ...prev, [q.field]: !prev[q.field] }))}
                    >
                      <HelpCircle size={12} /> Why asked?
                    </button>
                  )}
                </div>

                <div className="elig-input-wrap">
                  <span className="elig-input-icon" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <select
                    id={`field-${q.field}`}
                    className="elig-select"
                    value={currentVal}
                    onChange={(e) => handleFieldChange(q.field, e.target.value)}
                  >
                    <option value="">-- Select --</option>
                    {q.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label?.[lang] || opt.label?.en}
                      </option>
                    ))}
                    <option value="unsure">{t('notSure')}</option>
                    <option value="__skip__">{t('skip')}</option>
                  </select>
                </div>

                {isSensitive && expandedWhy[q.field] ? (
                  <div className="elig-field-helper" style={{ color: '#1e40af' }}>
                    {helperText} Choosing &quot;I&apos;m not sure&quot; or &quot;Skip&quot; never rejects you.
                  </div>
                ) : (
                  <div className="elig-field-helper">{helperText}</div>
                )}
              </div>
            );
          })}
        </div>

        <div className="elig-footer">
          <div className="elig-footer-note">
            Guidance only — leave any field as &quot;I&apos;m not sure&quot; if unknown. We never ask for Aadhaar or bank details here.
          </div>
          <div className="elig-footer-actions">
            <button type="button" className="elig-btn-reset" onClick={handleReset}>
              <RotateCcw size={15} /> Reset
            </button>
            <button type="submit" className="elig-btn-submit">
              Find Eligible Schemes
            </button>
          </div>
        </div>
      </form>

      {showResults && (() => {
        const eligibleMatches = matches.filter((m) => m.evaluation?.guidance_status === 'may_be_eligible');
        const needsInfoMatches = matches.filter((m) => m.evaluation?.guidance_status === 'needs_more_info');
        const displayed = resultTab === 'eligible' ? eligibleMatches : needsInfoMatches;

        return (
          <section ref={resultsRef} className="elig-results-section" aria-live="polite">
            <div className="elig-results-header">
              <div>
                <h2 className="elig-results-title">
                  Matching Schemes ({eligibleMatches.length} likely)
                </h2>
              </div>
              <div className="elig-results-tabs">
                <button
                  type="button"
                  className={`elig-tab-btn ${resultTab === 'eligible' ? 'active' : ''}`}
                  onClick={() => setResultTab('eligible')}
                >
                  May be eligible ({eligibleMatches.length})
                </button>
                <button
                  type="button"
                  className={`elig-tab-btn ${resultTab === 'needs_info' ? 'active' : ''}`}
                  onClick={() => setResultTab('needs_info')}
                >
                  Needs more info ({needsInfoMatches.length})
                </button>
                <Link to="/matches" className="elig-tab-btn" style={{ textDecoration: 'none' }}>
                  Full Match Report
                </Link>
              </div>
            </div>

            <div className="banner banner-warning" style={{ marginBottom: 16 }}>
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{t('guidanceBanner')}</span>
            </div>

            {displayed.length === 0 ? (
              <div className="elig-card" style={{ textAlign: 'center' }}>
                <p style={{ margin: '0 0 12px', color: 'var(--text-muted)' }}>
                  {resultTab === 'eligible'
                    ? 'No schemes matched all of your current answers. Check "Needs more info" or adjust your profile filters above.'
                    : 'No schemes in the "Needs more info" list for your current answers.'}
                </p>
                {resultTab === 'eligible' && needsInfoMatches.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setResultTab('needs_info')}
                  >
                    View {needsInfoMatches.length} scheme(s) needing more info
                  </button>
                )}
              </div>
            ) : (
              <div className="elig-results-grid">
                {displayed.map((s) => {
                  const ev = s.evaluation || {};
                  const isSaved = user ? savedMap[s.id] : guestSavedIds.includes(s.id);
                  return (
                    <article
                      key={s.id}
                      className="elig-result-card"
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        if (e.target.closest('a, button')) return;
                        navigate(`/schemes/${s.id}`);
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                          {ev.guidance_status === 'may_be_eligible' ? (
                            <span className="badge badge-success"><CheckCircle2 size={13} /> {t('mayBeEligible')}</span>
                          ) : (
                            <span className="badge badge-warning"><HelpCircle size={13} /> {t('needsMoreInfo')}</span>
                          )}
                          <span className="badge badge-neutral">{s.category}</span>
                          <span className="badge badge-neutral">{(s.states || []).join(', ')}</span>
                        </div>
                        <h3 style={{ margin: '0 0 6px', fontSize: '1.12rem' }}>
                          <Link to={`/schemes/${s.id}`}>{s.name}</Link>
                        </h3>
                        <p style={{ margin: '0 0 10px', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                          {s.benefit_amount} — {s.summary}
                        </p>
                        {ev.matched_rules?.length > 0 && (
                          <div style={{ fontSize: '0.82rem', color: 'var(--success)', marginBottom: 4 }}>
                            Fits: {ev.matched_rules.join(' · ')}
                          </div>
                        )}
                        {ev.unknown_rules?.length > 0 && (
                          <div style={{ fontSize: '0.82rem', color: 'var(--warning)' }}>
                            Needs info: {ev.unknown_rules.join(' · ')}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTop: '1px solid #e2e8f0' }}>
                        <Link to={`/schemes/${s.id}`} className="btn btn-primary btn-sm">
                          View Documents ({(s.required_documents || []).length})
                        </Link>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className={`btn btn-sm ${isSaved ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => handleSave(s.id)}
                          >
                            <Bookmark size={14} /> {isSaved ? t('saved') : t('saveToMySchemes')}
                          </button>
                          {s.official_url && (
                            <a href={s.official_url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                              Official <ExternalLink size={13} />
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );
      })()}
    </div>
  );
}
