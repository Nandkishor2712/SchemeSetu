import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Briefcase,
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
  } = useApp();

  const [questions, setQuestions] = useState([]);
  const [matchSummary, setMatchSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [expandedWhy, setExpandedWhy] = useState({});
  const evalSeqRef = useRef(0);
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

      setQuestions(nextQuestions);
      setProfileAnswers(cleanProfile);
      setSkippedFields(cleanSkipped);
      setMatchSummary({
        mayQualify: (res.may_qualify || []).length,
        needsMoreInfo: (res.needs_more_info || []).length,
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
  }, [lang]);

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
    setProfileAnswers({});
    setSkippedFields([]);
    runEvaluate({}, [], false);
  };

  const handleFindSchemes = (e) => {
    e.preventDefault();
    setHasCompletedCheck(true);
    navigate('/matches');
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
    </div>
  );
}
