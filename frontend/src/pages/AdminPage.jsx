import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Plus, CheckCircle, Archive, MessageSquare, History, Edit3 } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

const EMPTY_SCHEME = {
  name: '',
  summary: '',
  benefit_summary: '',
  benefit_type: 'Cash Transfer',
  category: 'Social Welfare',
  audiences: ['family'],
  states: ['All India'],
  eligibility_text: '',
  eligibility_rules: [],
  required_documents: ['aadhaar', 'bank_passbook'],
  application_steps: ['Check eligibility on official portal.', 'Submit application with documents.'],
  official_apply_url: 'https://www.myscheme.gov.in/',
  official_source_url: 'https://www.myscheme.gov.in/',
  deadline: '',
  deadline_verified: false,
  last_checked_date: '2026-12-28',
  review_status: 'in_review',
  verification_notes: '',
  version: '1.0',
  translations: { hi: { name: '', summary: '' }, mr: { name: '', summary: '' } },
  machine_translated_flags: { hi: false, mr: false },
};

export default function AdminPage() {
  const { user, previewAsUser, setPreviewAsUser } = useApp();
  const [tab, setTab] = useState('dashboard'); // dashboard | schemes | feedback | users | audit
  const [dashboard, setDashboard] = useState(null);
  const [schemes, setSchemes] = useState([]);
  const [schemeSearch, setSchemeSearch] = useState('');
  const [schemeStatusFilter, setSchemeStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [adminUsers, setAdminUsers] = useState([]);
  const [pendingRoles, setPendingRoles] = useState({});
  const [userSearch, setUserSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [savingScheme, setSavingScheme] = useState(false);
  const [schemeFieldErrors, setSchemeFieldErrors] = useState({});
  const [previewMode, setPreviewMode] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadAll = async () => {
    setErr('');
    try {
      const [d, s, f, a] = await Promise.all([
        api.adminDashboard(),
        api.adminSchemes(),
        api.adminFeedback(),
        api.adminAuditLogs(),
      ]);
      setDashboard(d);
      setSchemes(s.schemes || []);
      setFeedback(f.reports || []);
      setAuditLogs(a.logs || []);
      if (user?.role === 'admin') {
        const u = await api.adminUsers();
        setAdminUsers(u.users || []);
      }
    } catch (e) {
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (user && (user.role === 'admin' || user.role === 'reviewer')) {
      loadAll();
      try {
        const savedDraft = localStorage.getItem('schemesetu_admin_draft');
        if (savedDraft && !editing) {
          const parsed = JSON.parse(savedDraft);
          if (parsed?.editing?.name) {
            setEditing(parsed.editing);
            setIsNew(Boolean(parsed.isNew));
            setTab('schemes');
            setMsg('Restored your unsaved scheme draft.');
          }
        }
      } catch {}
    }
  }, [user]);

  useEffect(() => {
    if (editing) {
      try {
        localStorage.setItem('schemesetu_admin_draft', JSON.stringify({ editing, isNew }));
      } catch {}
    }
  }, [editing, isNew]);

  if (!user || (user.role !== 'admin' && user.role !== 'reviewer')) {
    return (
      <div className="container">
        <div className="banner banner-error">
          Access restricted. Please <Link to="/profile" state={{ from: '/admin' }}>sign in</Link> with an Admin or Reviewer account to access this area.
        </div>
      </div>
    );
  }

  if (previewAsUser) {
    return (
      <div className="container" style={{ maxWidth: 680 }}>
        <div className="card">
          <h1 style={{ marginTop: 0, fontSize: '1.35rem' }}>Citizen Preview Mode Active</h1>
          <p style={{ color: 'var(--text-muted)' }}>
            Admin Console controls are hidden while you preview SchemeSetu as a regular citizen.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => setPreviewAsUser(false)}>
              Return to {user.role === 'admin' ? 'Admin' : 'Reviewer'} Console
            </button>
            <Link to="/" className="btn btn-secondary">Go to Home</Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveScheme = async (e) => {
    e.preventDefault();
    if (savingScheme) return;
    setErr('');
    setMsg('');
    const nextErrors = {};
    if (!editing.name?.trim()) nextErrors.name = 'Scheme name is required.';
    if (!editing.category?.trim()) nextErrors.category = 'Category is required.';
    if (!editing.benefit_summary?.trim()) nextErrors.benefit_summary = 'Benefit summary is required.';
    if (Object.keys(nextErrors).length > 0) {
      setSchemeFieldErrors(nextErrors);
      setErr('Please fix the highlighted scheme fields before saving.');
      return;
    }
    setSchemeFieldErrors({});
    setSavingScheme(true);
    try {
      if (isNew) {
        await api.adminCreateScheme(editing);
        setMsg('Scheme created and added to review queue.');
      } else {
        await api.adminUpdateScheme(editing.id, editing);
        setMsg(`Scheme "${editing.name}" updated.`);
      }
      setEditing(null);
      setIsNew(false);
      localStorage.removeItem('schemesetu_admin_draft');
      await loadAll();
    } catch (error) {
      setErr(error.message || 'Could not save scheme.');
    } finally {
      setSavingScheme(false);
    }
  };

  const handlePublish = async (id) => {
    setErr('');
    try {
      await api.adminPublishScheme(id);
      setMsg(`Scheme ${id} published.`);
      await loadAll();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleArchive = async (id, name) => {
    if (!window.confirm(`Archive scheme "${name || id}"? It will be hidden from public search.`)) return;
    setErr('');
    try {
      await api.adminArchiveScheme(id);
      setMsg(`Scheme ${id} archived.`);
      await loadAll();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleResolveFeedback = async (id, status) => {
    await api.adminUpdateFeedback(id, { status });
    await loadAll();
  };

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h1 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={24} color="var(--primary)" /> Admin & Content Manager
          </h1>
          <div style={{ color: 'var(--text-muted)' }}>
            Signed in as <strong>{user.name}</strong> ({user.role.toUpperCase()})
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            setEditing({ ...EMPTY_SCHEME });
            setIsNew(true);
            setTab('schemes');
          }}
        >
          <Plus size={16} /> New Scheme
        </button>
      </div>

      {err && <div className="banner banner-error">{err}</div>}
      {msg && <div className="banner banner-success">{msg}</div>}
      <div className="banner banner-info" style={{ fontSize: '0.88rem', marginBottom: 14 }}>
        <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          {user.role === 'admin'
            ? 'Admin permissions: you can create/edit schemes, publish or archive records, manage user roles, and inspect audit logs.'
            : 'Reviewer permissions: you can create drafts, edit scheme content, and submit items for review. Publishing, archiving, and user role management require an Admin.'}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <button type="button" className={`btn btn-sm ${tab === 'dashboard' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('dashboard')}>Dashboard</button>
        <button type="button" className={`btn btn-sm ${tab === 'schemes' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('schemes')}>Scheme Manager ({schemes.length})</button>
        <button type="button" className={`btn btn-sm ${tab === 'feedback' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('feedback')}>
          <MessageSquare size={15} /> Open Feedback ({feedback.filter((f) => f.status === 'open').length}) · Resolved ({feedback.filter((f) => f.status !== 'open').length})
        </button>
        <button type="button" className={`btn btn-sm ${tab === 'audit' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('audit')}>
          <History size={15} /> Audit Log
        </button>
        {user.role === 'admin' && (
          <button type="button" className={`btn btn-sm ${tab === 'users' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('users')}>
            Users &amp; Roles ({adminUsers.length})
          </button>
        )}
      </div>

      {tab === 'dashboard' && dashboard && (
        <div>
          <div className="grid-3" style={{ marginBottom: 18 }}>
            <div className="card">
              <div style={{ color: 'var(--text-muted)' }}>Published Schemes</div>
              <div style={{ fontSize: '2rem', fontWeight: 700 }}>{dashboard.counts.published}</div>
            </div>
            <div className="card">
              <div style={{ color: 'var(--text-muted)' }}>Review Queue</div>
              <div style={{ fontSize: '2rem', fontWeight: 700 }}>{dashboard.counts.needs_review}</div>
            </div>
            <div className="card">
              <div style={{ color: 'var(--text-muted)' }}>Open User Reports</div>
              <div style={{ fontSize: '2rem', fontWeight: 700 }}>{dashboard.counts.open_feedback}</div>
            </div>
            <div className="card">
              <div style={{ color: 'var(--text-muted)' }}>Registered Accounts</div>
              <div style={{ fontSize: '2rem', fontWeight: 700 }}>{dashboard.counts.total_users ?? 0}</div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {dashboard.counts.active_users ?? 0} active · {dashboard.counts.unverified_users ?? 0} unverified
              </div>
            </div>
            <div className="card">
              <div style={{ color: 'var(--text-muted)' }}>Saved Bookmarks &amp; CSC</div>
              <div style={{ fontSize: '2rem', fontWeight: 700 }}>{(dashboard.counts.saved_bookmarks ?? 0) + (dashboard.counts.csc_applicants ?? 0)}</div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {dashboard.counts.saved_bookmarks ?? 0} user bookmarks · {dashboard.counts.csc_applicants ?? 0} CSC assisted
              </div>
            </div>
            <div className="card">
              <div style={{ color: 'var(--text-muted)', marginBottom: 6 }}>Live Integrations</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.86rem' }}>
                <span className={`badge ${dashboard.integrations?.email_otp_configured ? 'badge-success' : 'badge-warning'}`}>
                  Email OTP: {dashboard.integrations?.email_otp_configured ? 'Configured' : 'Not configured'}
                </span>
                <span className={`badge ${dashboard.integrations?.gemini_configured ? 'badge-success' : 'badge-neutral'}`}>
                  Gemini AI: {dashboard.integrations?.gemini_configured ? 'Live' : 'Grounded Fallback'}
                </span>
              </div>
            </div>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Items Needing Review</h2>
            {dashboard.needs_review_schemes.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>All schemes are currently reviewed and published.</p>
            ) : (
              dashboard.needs_review_schemes.map((s) => (
                <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <strong>{s.name}</strong> <span className="badge badge-warning">{s.review_status}</span>
                  </div>
                  {user.role === 'admin' && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handlePublish(s.id)}>
                      Publish
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'schemes' && (
        <div>
          {editing ? (
            <form onSubmit={handleSaveScheme} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 style={{ marginTop: 0 }}>{isNew ? 'Create New Scheme' : `Edit: ${editing.name}`}</h2>
              <div className="grid-2">
                <div>
                  <label className="field-label">Scheme Name</label>
                  <input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                  {schemeFieldErrors.name && <div style={{ color: 'var(--danger)', fontSize: '0.84rem', marginTop: 4 }}>{schemeFieldErrors.name}</div>}
                </div>
                <div>
                  <label className="field-label">Category</label>
                  <input className="input" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} />
                  {schemeFieldErrors.category && <div style={{ color: 'var(--danger)', fontSize: '0.84rem', marginTop: 4 }}>{schemeFieldErrors.category}</div>}
                </div>
                <div>
                  <label className="field-label">Benefit Summary</label>
                  <input className="input" value={editing.benefit_summary} onChange={(e) => setEditing({ ...editing, benefit_summary: e.target.value })} />
                  {schemeFieldErrors.benefit_summary && <div style={{ color: 'var(--danger)', fontSize: '0.84rem', marginTop: 4 }}>{schemeFieldErrors.benefit_summary}</div>}
                </div>
                <div>
                  <label className="field-label">Benefit Type</label>
                  <input className="input" required value={editing.benefit_type} onChange={(e) => setEditing({ ...editing, benefit_type: e.target.value })} />
                </div>
                <div>
                  <label className="field-label">Official Apply URL</label>
                  <input className="input" required value={editing.official_apply_url} onChange={(e) => setEditing({ ...editing, official_apply_url: e.target.value })} />
                </div>
                <div>
                  <label className="field-label">Official Source URL</label>
                  <input className="input" required value={editing.official_source_url} onChange={(e) => setEditing({ ...editing, official_source_url: e.target.value })} />
                </div>
                <div>
                  <label className="field-label">Last Checked Date</label>
                  <input className="input" required value={editing.last_checked_date} onChange={(e) => setEditing({ ...editing, last_checked_date: e.target.value })} />
                </div>
                <div>
                  <label className="field-label">Review Status</label>
                  <select className="select" value={editing.review_status} onChange={(e) => setEditing({ ...editing, review_status: e.target.value })}>
                    <option value="draft">Draft</option>
                    <option value="in_review">In Review</option>
                    {user.role === 'admin' && <option value="published">Published</option>}
                    {user.role === 'admin' && <option value="archived">Archived</option>}
                  </select>
                </div>
              </div>

              <div>
                <label className="field-label">Plain-Language Summary</label>
                <textarea className="textarea" required value={editing.summary} onChange={(e) => setEditing({ ...editing, summary: e.target.value })} />
              </div>

              <div>
                <label className="field-label">Eligibility Guidance Text</label>
                <textarea className="textarea" value={editing.eligibility_text} onChange={(e) => setEditing({ ...editing, eligibility_text: e.target.value })} />
              </div>

              <div>
                <label className="field-label">Verification Notes</label>
                <input className="input" value={editing.verification_notes || ''} onChange={(e) => setEditing({ ...editing, verification_notes: e.target.value })} />
              </div>

              <div className="grid-2">
                <div>
                  <label className="field-label">Hindi Name Translation</label>
                  <input
                    className="input"
                    value={editing.translations?.hi?.name || ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        translations: { ...editing.translations, hi: { ...(editing.translations?.hi || {}), name: e.target.value } },
                      })
                    }
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: '0.88rem' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(editing.machine_translated_flags?.hi)}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          machine_translated_flags: { ...(editing.machine_translated_flags || {}), hi: e.target.checked },
                        })
                      }
                    />
                    Flag Hindi as machine-translated (needs human review)
                  </label>
                </div>
                <div>
                  <label className="field-label">Marathi Name Translation</label>
                  <input
                    className="input"
                    value={editing.translations?.mr?.name || ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        translations: { ...editing.translations, mr: { ...(editing.translations?.mr || {}), name: e.target.value } },
                      })
                    }
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: '0.88rem' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(editing.machine_translated_flags?.mr)}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          machine_translated_flags: { ...(editing.machine_translated_flags || {}), mr: e.target.checked },
                        })
                      }
                    />
                    Flag Marathi as machine-translated (needs human review)
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-primary" disabled={savingScheme}>
                  {savingScheme ? 'Saving...' : 'Save Scheme'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setPreviewMode(!previewMode)}>
                  {previewMode ? 'Hide Preview' : 'Preview Draft'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => { setEditing(null); setIsNew(false); setPreviewMode(false); localStorage.removeItem('schemesetu_admin_draft'); }}>Cancel</button>
              </div>

              {previewMode && (
                <div className="card" style={{ background: 'var(--surface-alt)', marginTop: 10 }}>
                  <div className="badge badge-warning" style={{ marginBottom: 6 }}>PREVIEW (Not Published Yet)</div>
                  <h3 style={{ margin: '4px 0' }}>{editing.name || 'Untitled Scheme'}</h3>
                  <p style={{ margin: '4px 0' }}>{editing.summary}</p>
                  <p style={{ margin: '4px 0', fontWeight: 600 }}>Benefit: {editing.benefit_summary}</p>
                  <p style={{ margin: '4px 0', fontSize: '0.9rem' }}>
                    Source: {editing.official_source_url} · Last checked: {editing.last_checked_date}
                  </p>
                </div>
              )}
            </form>
          ) : (() => {
            const counts = {
              all: schemes.length,
              published: schemes.filter((s) => s.review_status === 'published').length,
              in_review: schemes.filter((s) => s.review_status === 'in_review').length,
              archived: schemes.filter((s) => s.review_status === 'archived').length,
            };
            const q = schemeSearch.trim().toLowerCase();
            const filteredSchemes = schemes.filter((s) => {
              if (schemeStatusFilter !== 'all' && s.review_status !== schemeStatusFilter) return false;
              if (!q) return true;
              const hay = `${s.id} ${s.name_en || s.name || ''} ${s.category || ''} ${s.department || ''} ${(s.states || []).join(' ')}`.toLowerCase();
              return hay.includes(q);
            });
            return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <input
                  type="search"
                  className="input"
                  style={{ flex: '1 1 240px', maxWidth: 360 }}
                  placeholder="Search by scheme name, ID, category, or state..."
                  value={schemeSearch}
                  onChange={(e) => setSchemeSearch(e.target.value)}
                  aria-label="Search schemes in Scheme Manager"
                />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {[
                    { id: 'all', label: `All (${counts.all})` },
                    { id: 'published', label: `Published (${counts.published})` },
                    { id: 'in_review', label: `In Review (${counts.in_review})` },
                    { id: 'archived', label: `Archived (${counts.archived})` },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`btn btn-sm ${schemeStatusFilter === opt.id ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setSchemeStatusFilter(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                  {(schemeSearch || schemeStatusFilter !== 'all') && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => { setSchemeSearch(''); setSchemeStatusFilter('all'); }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {filteredSchemes.length === 0 ? (
                <div className="card">
                  <p style={{ margin: 0, color: 'var(--text-muted)' }}>No schemes match your search or status filter.</p>
                </div>
              ) : filteredSchemes.map((s) => (
                <div key={s.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                      <span className={`badge ${s.review_status === 'published' ? 'badge-success' : 'badge-warning'}`}>{s.review_status}</span>
                      <span className="badge badge-neutral">{s.category}</span>
                      <span className="badge badge-neutral">{(s.states || []).join(', ')}</span>
                      <span className="badge badge-neutral">Checked: {s.last_checked_date}</span>
                    </div>
                    <strong>{s.name_en || s.name}</strong>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setEditing(s); setIsNew(false); }}>
                      <Edit3 size={15} /> Edit
                    </button>
                    {user.role === 'admin' && s.review_status !== 'published' && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handlePublish(s.id)}>
                        <CheckCircle size={15} /> Publish
                      </button>
                    )}
                    {user.role === 'admin' && s.review_status !== 'archived' && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleArchive(s.id, s.name_en || s.name)}>
                        <Archive size={15} /> Archive
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            );
          })()}
        </div>
      )}

      {tab === 'feedback' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {feedback.length === 0 ? (
            <div className="card"><p style={{ margin: 0 }}>No user feedback reports yet.</p></div>
          ) : (
            feedback.map((f) => (
              <div key={f.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <span className={`badge ${f.status === 'open' ? 'badge-warning' : 'badge-success'}`}>{f.status}</span>{' '}
                    <span className="badge badge-neutral">
                      {f.issue_type === 'suggestion'
                        ? 'Suggestion / New Scheme'
                        : f.issue_type === 'general_feedback'
                        ? 'General Feedback'
                        : f.issue_type}
                    </span>{' '}
                    {f.scheme_id ? `on ${f.scheme_id}` : '(General / Help Page)'}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {f.status === 'open' && (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handleResolveFeedback(f.id, 'resolved')}>Mark Resolved</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleResolveFeedback(f.id, 'dismissed')}>Dismiss</button>
                      </>
                    )}
                  </div>
                </div>
                <p style={{ marginBottom: 8 }}>{f.description}</p>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                  <span>
                    <strong>Reported by:</strong> {f.reporter_name || 'Guest User'}
                  </span>
                  <span className="badge badge-neutral">{f.reporter_role || 'guest'}</span>
                  {f.reporter_email && <span>Email/Contact: {f.reporter_email}</span>}
                  {f.reporter_phone && f.reporter_phone !== f.reporter_email && <span>Phone: {f.reporter_phone}</span>}
                  {f.created_at && (
                    <span>
                      Submitted: {new Date(f.created_at.endsWith('Z') || f.created_at.includes('+') ? f.created_at : `${f.created_at}Z`).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'users' && user.role === 'admin' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Accounts, Roles &amp; Access</h2>
            <input
              type="search"
              className="input"
              style={{ maxWidth: 280 }}
              placeholder="Search name, email, or phone..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {adminUsers
              .filter((u) => {
                if (!userSearch.trim()) return true;
                const q = userSearch.trim().toLowerCase();
                return `${u.name} ${u.email || ''} ${u.phone || ''} ${u.role}`.toLowerCase().includes(q);
              })
              .map((u) => (
                <div key={u.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
                      <strong>{u.name}</strong>
                      <span className={`badge ${u.is_active ? 'badge-success' : 'badge-warning'}`}>
                        {u.is_active ? 'Active' : 'Unverified / Suspended'}
                      </span>
                      {u.email_verified && <span className="badge badge-neutral">Email Verified</span>}
                      {u.phone_verified && <span className="badge badge-neutral">Phone Verified</span>}
                    </div>
                    <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                      {u.email || 'No email'} · {u.phone || 'No phone'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {u.id === user.id ? (
                      <span className="badge badge-neutral" title="You cannot remove your own admin access">
                        {u.role} (You — locked)
                      </span>
                    ) : (
                      <>
                        <select
                          className="select"
                          style={{ width: 'auto', minHeight: 36 }}
                          value={pendingRoles[u.id] ?? u.role}
                          aria-label={`Role for ${u.name}`}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPendingRoles((prev) => ({ ...prev, [u.id]: val }));
                          }}
                        >
                          <option value="applicant">Citizen / Applicant</option>
                          <option value="guardian">Parent / Guardian</option>
                          <option value="csc_operator">CSC Operator</option>
                          <option value="reviewer">Reviewer</option>
                          <option value="admin">Admin</option>
                        </select>
                        {(pendingRoles[u.id] ?? u.role) !== u.role && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={async () => {
                              const nextRole = pendingRoles[u.id];
                              if (!window.confirm(`Change role for "${u.name}" from "${u.role}" to "${nextRole}"?`)) {
                                return;
                              }
                              setErr('');
                              try {
                                await api.adminUpdateUserRole(u.id, nextRole);
                                setPendingRoles((prev) => {
                                  const copy = { ...prev };
                                  delete copy[u.id];
                                  return copy;
                                });
                                setMsg(`Updated role for ${u.name} to ${nextRole}.`);
                                await loadAll();
                              } catch (e) {
                                setErr(e.message || 'Could not update role.');
                              }
                            }}
                          >
                            Save Role
                          </button>
                        )}
                      </>
                    )}
                    {u.id !== user.id && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={async () => {
                            const action = u.is_active ? 'Suspend' : 'Activate';
                            if (!window.confirm(`${action} account "${u.name}" (${u.email || u.phone || 'no contact'})?`)) return;
                            setErr('');
                            await api.adminUpdateUserStatus(u.id, !u.is_active);
                            setMsg(`${u.is_active ? 'Suspended' : 'Activated'} ${u.name}.`);
                            await loadAll();
                          }}
                        >
                          {u.is_active ? 'Suspend' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={async () => {
                            if (!window.confirm(`Delete account "${u.name}" permanently?`)) return;
                            setErr('');
                            await api.adminDeleteUser(u.id);
                            setMsg(`Deleted account ${u.name}.`);
                            await loadAll();
                          }}
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Administrative Audit Log</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {auditLogs.map((l) => (
              <div key={l.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: '0.92rem' }}>
                <strong>{l.action}</strong> on <code>{l.target_type}:{l.target_id}</code> by {l.actor_name} ({l.actor_role}) — {l.details}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
