import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { HelpCircle, Phone, Eye, Type, ExternalLink, Bot, MessageSquare, Send } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';
import ChatbotDrawer from '../components/ChatbotDrawer';

const GLOSSARY = [
  { term: 'DBT (Direct Benefit Transfer)', desc: 'Government money sent directly into your Aadhaar-linked bank account.' },
  { term: 'Aadhaar Seeding / NPCI Mapping', desc: 'Linking your Aadhaar number to one bank account at your bank branch so DBT payments arrive.' },
  { term: 'CSC (Common Service Centre)', desc: 'Local citizen service shop/kiosk where trained operators help you fill out online government forms.' },
  { term: 'UDID Card', desc: 'Unique Disability ID issued by the District Medical Board confirming disability percentage.' },
  { term: '7/12 Extract / Khatauni', desc: 'Official land ownership record maintained by the state revenue department.' },
];

export default function HelpPage() {
  const { user, t, highContrast, setHighContrast, largeText, setLargeText, lowBandwidth, setLowBandwidth } = useApp();
  const location = useLocation();
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    if (location.hash === '#feedback') {
      document.getElementById('feedback')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.hash]);
  const [issueType, setIssueType] = useState('suggestion');
  const [feedbackDesc, setFeedbackDesc] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [fbMsg, setFbMsg] = useState('');
  const [fbErr, setFbErr] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    setFbMsg('');
    setFbErr('');
    if (feedbackDesc.trim().length < 5) {
      setFbErr('Feedback should be of minimum 5 letters.');
      return;
    }
    setSubmittingFb(true);
    try {
      const res = await api.submitFeedback({
        scheme_id: null,
        issue_type: issueType,
        description: feedbackDesc.trim(),
        reporter_email: user?.email || user?.phone || reporterEmail.trim() || null,
      });
      setFbMsg(res.message || 'Thank you! Your feedback has been sent to our admins.');
      setFeedbackDesc('');
      setReporterEmail('');
    } catch (err) {
      setFbErr(err.message || 'Could not send feedback. Please try again.');
    } finally {
      setSubmittingFb(false);
    }
  };

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <h1 style={{ margin: 0 }}>{t('navHelp')}</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a href="#feedback" className="btn btn-secondary">
            <MessageSquare size={18} /> Send Feedback
          </a>
          <button type="button" className="btn btn-primary" onClick={() => setChatOpen(true)}>
            <Bot size={18} /> Open AI Help Assistant
          </button>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Eye size={20} /> Accessibility Options
        </h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${highContrast ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setHighContrast(!highContrast)}
          >
            <Eye size={16} /> High Contrast: {highContrast ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`btn ${largeText ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setLargeText(!largeText)}
          >
            <Type size={16} /> Larger Text: {largeText ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`btn ${lowBandwidth ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setLowBandwidth(!lowBandwidth)}
          >
            Low-Bandwidth (Lite) Mode: {lowBandwidth ? 'ON' : 'OFF'}
          </button>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <HelpCircle size={20} /> Frequently Asked Questions
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <strong>Does a "You may be eligible" match guarantee approval?</strong>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
              No. SchemeSetu provides plain-language guidance based on your answers. Final eligibility is always decided by the official government portal or department after verifying your documents.
            </p>
          </div>
          <div>
            <strong>Why does SchemeSetu say "Needs more info" instead of rejecting me?</strong>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
              "Unknown is not No." If you skipped a question or haven't answered yet, we never silently reject you — we show what is still needed.
            </p>
          </div>
          <div>
            <strong>Do I need to upload my Aadhaar or certificates here?</strong>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>
              No. You can browse schemes, check eligibility, and build your document checklist without uploading any identity documents.
            </p>
          </div>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginTop: 0 }}>Plain-Language Glossary</h2>
        <dl style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {GLOSSARY.map((item) => (
            <div key={item.term}>
              <dt style={{ fontWeight: 700 }}>{item.term}</dt>
              <dd style={{ margin: '2px 0 0', color: 'var(--text-muted)' }}>{item.desc}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Phone size={20} /> Verified Official Support Portals
        </h2>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <li>
            <a href="https://www.myscheme.gov.in/" target="_blank" rel="noreferrer">
              myScheme Portal (Government of India) <ExternalLink size={13} />
            </a>
          </li>
          <li>
            <a href="https://web.umang.gov.in/" target="_blank" rel="noreferrer">
              UMANG App / Portal <ExternalLink size={13} />
            </a>
          </li>
          <li>
            <a href="https://locator.csccloud.in/" target="_blank" rel="noreferrer">
              Find Nearest Common Service Centre (CSC) <ExternalLink size={13} />
            </a>
          </li>
          <li>National Toll-Free Helpline for Scholarships (NSP): <strong>0120-6619540</strong></li>
        </ul>
      </section>

      <section id="feedback" className="card" style={{ marginTop: 18 }}>
        <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          <MessageSquare size={20} /> Send Feedback to Admins
        </h2>
        <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
          Found confusing wording, a missing scheme, or a bug? Send a message directly to the SchemeSetu admin &amp; review team.
          {user && (
            <> Sending as <strong>{user.name}</strong> ({user.email || user.phone}).</>
          )}
        </p>

        {fbMsg && <div role="status" className="banner banner-success">{fbMsg}</div>}
        {fbErr && <div role="alert" className="banner banner-error">{fbErr}</div>}

        <form onSubmit={handleFeedbackSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="field-label" htmlFor="help-fb-type">Feedback Category</label>
            <select
              id="help-fb-type"
              className="select"
              value={issueType}
              onChange={(e) => setIssueType(e.target.value)}
            >
              <option value="suggestion">Suggestion / Request a New Scheme</option>
              <option value="general_feedback">General Feedback / Appreciation</option>
              <option value="unclear">Confusing / Unclear Information</option>
              <option value="incorrect">Incorrect Eligibility or Details</option>
              <option value="outdated">Outdated Scheme / Deadline</option>
              <option value="broken_link">Broken Link or Technical Bug</option>
            </select>
          </div>

          {!user && (
            <div>
              <label className="field-label" htmlFor="help-fb-email">Your Email or Phone (optional)</label>
              <input
                id="help-fb-email"
                type="text"
                className="input"
                placeholder="Optional — so admins know who sent this"
                value={reporterEmail}
                onChange={(e) => setReporterEmail(e.target.value)}
              />
            </div>
          )}

          <div>
            <label className="field-label" htmlFor="help-fb-desc">Your Message</label>
            <textarea
              id="help-fb-desc"
              className="input"
              rows={3}
              required
              placeholder="Describe the issue, missing scheme, or suggestion (minimum 5 letters)..."
              value={feedbackDesc}
              onChange={(e) => setFeedbackDesc(e.target.value)}
            />
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4 }}>
              Minimum 5 letters required.
            </div>
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={submittingFb}>
              <Send size={16} /> {submittingFb ? 'Sending...' : 'Send Feedback'}
            </button>
          </div>
        </form>
      </section>

      <ChatbotDrawer open={chatOpen} onClose={() => setChatOpen(false)} />
    </div>
  );
}
