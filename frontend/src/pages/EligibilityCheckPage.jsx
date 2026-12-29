import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, SkipForward, ShieldCheck, HelpCircle, Volume2, RotateCcw, Users } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

export default function EligibilityCheckPage() {
  const {
    lang,
    t,
    profileAnswers,
    setProfileAnswers,
    skippedFields,
    setSkippedFields,
    hasCompletedCheck,
    setHasCompletedCheck,
    familyProfiles,
    activeProfileId,
    switchFamilyProfile,
    user,
  } = useApp();
  const [questions, setQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showWhyAsked, setShowWhyAsked] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (hasCompletedCheck && !location.state?.edit) {
      setProfileAnswers({});
      setSkippedFields([]);
      setHasCompletedCheck(false);
      setCurrentIndex(0);
    }
  }, []);

  useEffect(() => {
    if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
      document.activeElement.blur();
    }
  }, [currentIndex]);

  useEffect(() => {
    let active = true;
    setLoadError('');
    api.evaluateProfile(profileAnswers, skippedFields, lang)
      .then((res) => {
        if (!active) return;
        const nextQuestions = res.applicable_questions || [];
        setQuestions(nextQuestions);
        setCurrentIndex((idx) => (nextQuestions.length > 0 ? Math.min(idx, nextQuestions.length - 1) : 0));
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.message || 'Unable to load questions. Please check that the backend is running.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [lang]);

  if (loading) return <div className="container"><p>Loading questions...</p></div>;
  if (loadError) {
    return (
      <div className="container" style={{ maxWidth: 680 }}>
        <div className="banner banner-error">{loadError}</div>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    );
  }

  const currentQ = questions[currentIndex];
  const progress = questions.length > 0 ? Math.round(((currentIndex + 1) / questions.length) * 100) : 100;
  const remainingCount = Math.max(0, questions.length - (currentIndex + 1));
  const activeProfile = familyProfiles.find((p) => p.id === activeProfileId);
  const isSensitiveQ = currentQ && ['annual_income_band', 'is_widow', 'has_disability', 'category'].includes(currentQ.field);

  const selectAnswer = async (value) => {
    const field = currentQ.field;
    const updated = { ...profileAnswers, [field]: value };
    const nextSkipped = skippedFields.filter((f) => f !== field);

    try {
      const res = await api.evaluateProfile(updated, nextSkipped, lang);
      const nextQuestions = res.applicable_questions || [];
      const cleanProfile = res.pruned_profile || updated;
      const cleanSkipped = res.pruned_skipped || nextSkipped;

      setProfileAnswers(cleanProfile);
      setSkippedFields(cleanSkipped);
      setQuestions(nextQuestions);

      if (user) {
        api.updateProfile({ profile_data: cleanProfile }).catch(() => {});
      }

      const newPos = nextQuestions.findIndex((q) => q.field === field);
      const nextIdx = newPos >= 0 ? newPos + 1 : currentIndex;
      if (nextIdx < nextQuestions.length) {
        setCurrentIndex(nextIdx);
      } else {
        setHasCompletedCheck(true);
        navigate('/matches');
      }
    } catch {
      setProfileAnswers(updated);
      setSkippedFields(nextSkipped);
      if (currentIndex + 1 < questions.length) {
        setCurrentIndex(currentIndex + 1);
      } else {
        setHasCompletedCheck(true);
        navigate('/matches');
      }
    }
  };

  const handleSkip = () => {
    if (currentQ) {
      setSkippedFields((prev) => [...new Set([...prev, currentQ.field])]);
    }
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex(currentIndex + 1);
    } else {
      setHasCompletedCheck(true);
      navigate('/matches');
    }
  };

  const handleSeeMatches = () => {
    setHasCompletedCheck(true);
    navigate('/matches');
  };

  const handleReset = () => {
    setProfileAnswers({});
    setSkippedFields([]);
    setHasCompletedCheck(false);
    setCurrentIndex(0);
  };

  const handleBack = () => {
    if (currentIndex > 0) setCurrentIndex(currentIndex - 1);
  };

  const speakQuestion = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis || !currentQ) return;
    window.speechSynthesis.cancel();
    const text = `${currentQ.label?.[lang] || currentQ.label?.en}. ${currentQ.helper?.[lang] || currentQ.helper?.en || ''}`;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="container" style={{ maxWidth: 680 }}>
      <h1 style={{ marginTop: 0, marginBottom: 10 }}>{t('navCheck')}</h1>
      <div className="card" style={{ padding: '12px 14px', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Users size={18} color="var(--primary)" />
          <label htmlFor="elig-profile-switch" style={{ fontWeight: 600 }}>Checking for:</label>
          <select
            id="elig-profile-switch"
            className="select"
            style={{ width: 'auto', minHeight: 38 }}
            value={activeProfileId}
            onChange={(e) => {
              switchFamilyProfile(e.target.value);
              setCurrentIndex(0);
            }}
          >
            {familyProfiles.map((fp) => (
              <option key={fp.id} value={fp.id}>{fp.label}</option>
            ))}
          </select>
        </div>
        <Link to="/profile" style={{ fontSize: '0.88rem' }}>Manage family profiles</Link>
      </div>
      <div className="banner banner-info" style={{ fontSize: '0.92rem' }}>
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          One simple question at a time. We never ask for Aadhaar or identity documents here. You can skip any question.
        </span>
      </div>

      {currentQ ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
            <span>Question {currentIndex + 1} of {questions.length}</span>
            <span>{progress}%</span>
          </div>
          <div className="progress-bar" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <div>
              <h2 style={{ marginTop: 8, marginBottom: 6, fontSize: '1.3rem' }}>
                {currentQ.label?.[lang] || currentQ.label?.en}
              </h2>
              <p style={{ color: 'var(--text-muted)', marginTop: 0, marginBottom: 10 }}>
                {currentQ.helper?.[lang] || currentQ.helper?.en}
              </p>
              {isSensitiveQ && (
                <div style={{ marginBottom: 14 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setShowWhyAsked(!showWhyAsked)}
                  >
                    <HelpCircle size={14} /> Why am I being asked this?
                  </button>
                  {showWhyAsked && (
                    <div className="banner banner-info" style={{ marginTop: 8, marginBottom: 0, fontSize: '0.88rem' }}>
                      This detail is only used to check schemes whose official rules depend on it. It is never used to reject you if you choose "Skip" or "I'm not sure".
                    </div>
                  )}
                </div>
              )}
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={speakQuestion} title={t('readAloud')}>
              <Volume2 size={16} /> {t('readAloud')}
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {currentQ.type === 'dropdown' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <select
                  className="select"
                  value={profileAnswers[currentQ.field] && profileAnswers[currentQ.field] !== 'unsure' ? profileAnswers[currentQ.field] : ''}
                  onChange={(e) => {
                    if (e.target.value) selectAnswer(e.target.value);
                  }}
                  aria-label={currentQ.label?.[lang] || currentQ.label?.en}
                >
                  <option value="">-- Select your State / UT --</option>
                  {currentQ.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label?.[lang] || opt.label?.en}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              currentQ.options.map((opt) => {
                const selected = profileAnswers[currentQ.field] === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`option-btn ${selected ? 'selected' : ''}`}
                    onClick={() => selectAnswer(opt.value)}
                  >
                    <span>{opt.label?.[lang] || opt.label?.en}</span>
                    {selected && <Check size={18} />}
                  </button>
                );
              })
            )}
            <button
              type="button"
              className={`option-btn ${profileAnswers[currentQ.field] === 'unsure' ? 'selected' : ''}`}
              onClick={() => selectAnswer('unsure')}
              style={{ borderStyle: 'dashed' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <HelpCircle size={18} /> {t('notSure')}
              </span>
              {profileAnswers[currentQ.field] === 'unsure' && <Check size={18} />}
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={handleBack} disabled={currentIndex === 0}>
                <ArrowLeft size={16} /> {t('back')}
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleReset} title="Clear all answers">
                <RotateCcw size={16} /> Clear
              </button>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={handleSkip}>
                <SkipForward size={16} /> {t('skip')}
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSeeMatches}>
                See matches with current answers {remainingCount > 0 ? `(${remainingCount} left)` : ''} <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="card">
          <p>All questions answered!</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/matches')}>
            {t('seeMatches')}
          </button>
        </div>
      )}
    </div>
  );
}
