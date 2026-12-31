import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ExternalLink,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Bookmark,
  Flag,
  FileCheck2,
  ShieldAlert,
  Bot,
} from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';
import ChatbotDrawer from '../components/ChatbotDrawer';

export default function SchemeDetailPage() {
  const { id } = useParams();
  const { lang, t, user, guestSavedIds, setGuestSavedIds } = useApp();
  const [scheme, setScheme] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  // Risk checker state
  const [nameMatches, setNameMatches] = useState(true);
  const [dobMatches, setDobMatches] = useState(true);
  const [bankDbt, setBankDbt] = useState(true);
  const [incomeMonths, setIncomeMonths] = useState(3);
  const [checkedDocs, setCheckedDocs] = useState([]);
  const [riskResult, setRiskResult] = useState(null);

  // Feedback form state
  const [showReport, setShowReport] = useState(false);
  const [issueType, setIssueType] = useState('outdated');
  const [issueDesc, setIssueDesc] = useState('');
  const [reportSent, setReportSent] = useState(false);

  useEffect(() => {
    setLoading(true);
    api.getScheme(id, lang)
      .then((res) => setScheme(res.scheme))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id, lang]);

  useEffect(() => {
    if (user) {
      api.listMySchemes(lang)
        .then((res) => {
          const match = (res.saved_schemes || []).find((x) => x.scheme_id === id);
          if (match) {
            setIsSaved(true);
            setCheckedDocs(match.checked_documents || []);
          }
        })
        .catch(() => {});
    } else {
      setIsSaved(guestSavedIds.includes(id));
    }
  }, [id, user, lang, guestSavedIds]);

  const handleSave = async () => {
    if (user) {
      await api.saveScheme({ scheme_id: id, status: 'Interested', checked_documents: checkedDocs });
      setIsSaved(true);
    } else {
      setGuestSavedIds((prev) => [...new Set([...prev, id])]);
      setIsSaved(true);
    }
  };

  const toggleDoc = async (docId) => {
    const next = checkedDocs.includes(docId)
      ? checkedDocs.filter((d) => d !== docId)
      : [...checkedDocs, docId];
    setCheckedDocs(next);
    if (user && isSaved) {
      api.updateSavedScheme(id, { checked_documents: next }).catch(() => {});
    }
  };

  const runRiskCheck = async () => {
    const res = await api.runRiskCheck({
      scheme_id: id,
      name_matches_across_docs: nameMatches,
      dob_matches_across_docs: dobMatches,
      bank_dbt_seeded: bankDbt,
      income_cert_months_old: Number(incomeMonths),
      checked_documents: checkedDocs,
    });
    setRiskResult(res);
  };

  const [reportErr, setReportErr] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const submitReport = async (e) => {
    e.preventDefault();
    setReportSent(false);
    setReportErr('');
    if (issueDesc.trim().length < 5) {
      setReportErr('Feedback should be of minimum 5 letters.');
      return;
    }
    setReportSubmitting(true);
    try {
      await api.submitFeedback({
        scheme_id: id,
        issue_type: issueType,
        description: issueDesc.trim(),
        reporter_email: user?.email || user?.phone || null,
      });
      setReportSent(true);
      setIssueDesc('');
    } catch (err) {
      setReportErr(err.message || 'Could not submit report. Please try again.');
    } finally {
      setReportSubmitting(false);
    }
  };

  if (loading) return <div className="container"><p>Loading scheme details...</p></div>;
  if (error || !scheme) return <div className="container"><div className="banner banner-error">{error || 'Not found'}</div></div>;

  return (
    <div className="container">
      <div className="no-print" style={{ marginBottom: 12 }}>
        <Link to="/schemes">← Back to schemes</Link>
      </div>

      <article className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <span className="badge badge-neutral">{scheme.category}</span>
              <span className="badge badge-neutral">{scheme.benefit_type}</span>
              <span className={`badge ${scheme.states.includes('All India') ? 'badge-success' : 'badge-warning'}`}>
                {scheme.states.includes('All India') ? 'All India' : `State-specific: ${scheme.states.join(', ')}`}
              </span>
              {scheme.review_status === 'archived' && (
                <span className="badge badge-danger">Closed / Archived</span>
              )}
              <span className="badge badge-neutral">v{scheme.version} · {scheme.review_status}</span>
            </div>
            <h1 style={{ margin: '4px 0 8px' }}>{scheme.name}</h1>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setChatOpen(true)}>
              <Bot size={16} /> Help with AI
            </button>
            <button type="button" className={`btn btn-sm ${isSaved ? 'btn-primary' : 'btn-secondary'}`} onClick={handleSave}>
              <Bookmark size={16} /> {isSaved ? t('saved') : t('saveToMySchemes')}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
              <Printer size={16} /> {t('printChecklist')}
            </button>
          </div>
        </div>

        {/* Top Source & Trust Bar */}
        <div className="banner banner-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', marginTop: 8, marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Calendar size={15} /> <strong>{t('lastChecked')}:</strong> {scheme.last_checked_date}
            </span>
            {scheme.is_overdue_review && (
              <span className="badge badge-danger">Overdue for review (&gt;90 days)</span>
            )}
            <a href={scheme.official_source_url} target="_blank" rel="noreferrer" style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <ExternalLink size={14} /> {t('officialSource')}
            </a>
          </div>
          {!scheme.deadline_verified && (
            <span className="badge badge-warning">Deadline unverified — check official portal</span>
          )}
        </div>

        <p style={{ fontSize: '1.05rem', marginTop: 6 }}>{scheme.summary}</p>
        <div className="banner banner-success" style={{ marginBottom: 12 }}>
          <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Benefit / Support:</strong> {scheme.benefit_summary}
          </div>
        </div>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <div>
            <h2 style={{ fontSize: '1.05rem', marginBottom: 6 }}>Eligibility Guidance</h2>
            <p style={{ marginTop: 0 }}>{scheme.eligibility_text}</p>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: 4 }}>
              Guidance only — confirm rules on the{' '}
              <a href={scheme.official_source_url} target="_blank" rel="noreferrer">official source</a>{' '}
              (last checked {scheme.last_checked_date}).
            </p>
          </div>
          <div>
            <h2 style={{ fontSize: '1.05rem', marginBottom: 6 }}>Source & Verification</h2>
            <p style={{ margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Calendar size={15} /> <strong>{t('lastChecked')}:</strong> {scheme.last_checked_date}
            </p>
            <p style={{ margin: '0 0 6px' }}>
              <strong>Deadline:</strong>{' '}
              {scheme.deadline_verified
                ? scheme.deadline
                : scheme.deadline_unverified_note
                ? `${scheme.deadline_unverified_note} (Unverified — check official portal)`
                : 'Ongoing / No verified fixed deadline'}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }} className="no-print">
              <a href={scheme.official_apply_url} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                <ExternalLink size={15} /> {t('officialApply')}
              </a>
              <a href={scheme.official_source_url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
                <ExternalLink size={15} /> {t('officialSource')}
              </a>
            </div>
          </div>
        </div>
      </article>

      {/* Document Order Map (NetworkX DAG) */}
      <section className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <FileCheck2 size={20} color="var(--primary)" /> {t('docOrderMap')}
        </h2>
        <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
          Follow this prerequisite order so you don't make wasted trips. Tick off documents you already have ready:
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(scheme.document_order || []).map((doc) => {
            const checked = checkedDocs.includes(doc.id);
            return (
              <label
                key={doc.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 12,
                  padding: 12,
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  background: checked ? 'var(--success-soft)' : 'var(--surface)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleDoc(doc.id)}
                  style={{ width: 20, height: 20, marginTop: 3 }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700 }}>
                    Step {doc.step}: {doc.name}
                    {doc.is_prerequisite_only && (
                      <span className="badge badge-neutral" style={{ marginLeft: 8 }}>Prerequisite</span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                    Where to get: {doc.where_to_get} · Typical time: ~{doc.typical_days} day(s)
                    {doc.prerequisite_names?.length > 0 && (
                      <> · Needs first: {doc.prerequisite_names.join(', ')}</>
                    )}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      </section>

      {/* Application Steps */}
      <section className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginTop: 0 }}>Application Steps</h2>
        <ol style={{ paddingLeft: 20, marginBottom: 0 }}>
          {(scheme.application_steps || []).map((step, i) => (
            <li key={i} style={{ marginBottom: 8 }}>{step}</li>
          ))}
        </ol>
      </section>

      {/* Pre-Submission Rejection-Risk Check */}
      <section className="card no-print" style={{ marginBottom: 18 }}>
        <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldAlert size={20} color="var(--warning)" /> {t('riskCheckTitle')}
        </h2>
        <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
          Spot common mismatches before submitting your file:
        </p>

        <div className="grid-2" style={{ marginBottom: 14 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" checked={nameMatches} onChange={(e) => setNameMatches(e.target.checked)} style={{ width: 18, height: 18 }} />
            <span>Exact name spelling matches on Aadhaar, Bank & certificates</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" checked={dobMatches} onChange={(e) => setDobMatches(e.target.checked)} style={{ width: 18, height: 18 }} />
            <span>Date of Birth / Age matches across all documents</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" checked={bankDbt} onChange={(e) => setBankDbt(e.target.checked)} style={{ width: 18, height: 18 }} />
            <span>Bank account is Aadhaar-seeded (DBT enabled)</span>
          </label>
          <div>
            <label className="field-label" htmlFor="income-months">Income certificate age (months)</label>
            <input
              id="income-months"
              type="number"
              min={0}
              max={60}
              className="input"
              value={incomeMonths}
              onChange={(e) => setIncomeMonths(e.target.value)}
            />
          </div>
        </div>

        <button type="button" className="btn btn-primary" onClick={runRiskCheck}>
          Run Rejection-Risk Check
        </button>

        {riskResult && (
          <div style={{ marginTop: 14 }}>
            {riskResult.risks.length === 0 ? (
              <div className="banner banner-success">
                <CheckCircle2 size={18} />
                <div>Low rejection risk! Your documents and details look ready to submit.</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {riskResult.risks.map((r) => (
                  <div key={r.code} className={`banner ${r.severity === 'high' ? 'banner-error' : 'banner-warning'}`} style={{ marginBottom: 0 }}>
                    <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>{r.title}</strong> ({r.severity.toUpperCase()} RISK)
                      <div>{r.detail}</div>
                      <div style={{ marginTop: 4 }}><strong>Fix:</strong> {r.action}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Report Incorrect / Outdated Info */}
      <section className="card no-print">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowReport(!showReport)}>
          <Flag size={15} /> {t('reportIssue')}
        </button>
        {showReport && (
          <form onSubmit={submitReport} style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {reportSent && <div role="status" className="banner banner-success">Report submitted! Thank you — our review team has received your feedback.</div>}
            {reportErr && <div role="alert" className="banner banner-error">{reportErr}</div>}
            <div>
              <label className="field-label" htmlFor="issue-type">Issue type</label>
              <select id="issue-type" className="select" value={issueType} onChange={(e) => setIssueType(e.target.value)}>
                <option value="outdated">Information or deadline is outdated</option>
                <option value="incorrect">Eligibility or benefit detail is incorrect</option>
                <option value="unclear">Language is hard to understand</option>
                <option value="broken_link">Official link is broken</option>
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="issue-desc">What should we fix?</label>
              <textarea
                id="issue-desc"
                className="textarea"
                required
                value={issueDesc}
                onChange={(e) => setIssueDesc(e.target.value)}
                placeholder="Describe what seems wrong or unclear (minimum 5 letters)..."
              />
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4 }}>
                Minimum 5 letters required.
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} disabled={reportSubmitting}>
              {reportSubmitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </form>
        )}
      </section>

      <ChatbotDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        schemeId={scheme.id}
        schemeName={scheme.name}
      />
    </div>
  );
}
