import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Printer, Trash2, ExternalLink, Bookmark } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

export default function MySchemesPage() {
  const { user, lang, t, guestSavedIds, setGuestSavedIds } = useApp();
  const [savedItems, setSavedItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      if (user) {
        const res = await api.listMySchemes(lang);
        setSavedItems(res.saved_schemes || []);
      } else {
        const loaded = await Promise.all(
          guestSavedIds.map((sid) =>
            api.getScheme(sid, lang)
              .then((r) => ({
                scheme_id: sid,
                status: 'Interested',
                checked_documents: [],
                scheme: r.scheme,
              }))
              .catch(() => null)
          )
        );
        setSavedItems(loaded.filter(Boolean));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user, lang, guestSavedIds]);

  const updateStatus = async (schemeId, status) => {
    if (user) {
      await api.updateSavedScheme(schemeId, { status });
      setSavedItems((prev) => prev.map((x) => (x.scheme_id === schemeId ? { ...x, status } : x)));
    }
  };

  const toggleDoc = async (schemeId, docId, currentDocs) => {
    const next = currentDocs.includes(docId)
      ? currentDocs.filter((d) => d !== docId)
      : [...currentDocs, docId];
    setSavedItems((prev) =>
      prev.map((x) => (x.scheme_id === schemeId ? { ...x, checked_documents: next } : x))
    );
    if (user) {
      await api.updateSavedScheme(schemeId, { checked_documents: next });
    }
  };

  const removeScheme = async (schemeId) => {
    if (user) {
      await api.removeSavedScheme(schemeId);
      setSavedItems((prev) => prev.filter((x) => x.scheme_id !== schemeId));
    } else {
      setGuestSavedIds((prev) => prev.filter((id) => id !== schemeId));
    }
  };

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <h1 style={{ margin: 0 }}>{t('navMySchemes')}</h1>
        {savedItems.length > 0 && (
          <button type="button" className="btn btn-secondary btn-sm no-print" onClick={() => window.print()}>
            <Printer size={16} /> {t('printChecklist')}
          </button>
        )}
      </div>

      {!user && (
        <div className="banner banner-info no-print">
          <Bookmark size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            You are browsing as a guest. Bookmarks are saved on this device only.{' '}
            <Link to="/profile">Sign in or create an account</Link> to save your progress across devices.
          </div>
        </div>
      )}

      {loading ? (
        <p>Loading your saved schemes...</p>
      ) : savedItems.length === 0 ? (
        <div className="card">
          <p style={{ marginTop: 0 }}>You haven't saved any schemes yet.</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/check" className="btn btn-primary btn-sm">{t('findSchemesForMe')}</Link>
            <Link to="/schemes" className="btn btn-secondary btn-sm">{t('browseAll')}</Link>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {savedItems.map((item) => {
            const s = item.scheme;
            const docs = s.document_order || [];
            const checkedCount = item.checked_documents.length;
            return (
              <article key={item.scheme_id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <h2 style={{ margin: '0 0 4px', fontSize: '1.15rem' }}>
                      <Link to={`/schemes/${s.id}`}>{s.name}</Link>
                    </h2>
                    <p style={{ margin: 0, color: 'var(--text-muted)' }}>{s.benefit_summary}</p>
                  </div>
                  <div className="no-print" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {user && (
                      <select
                        className="select"
                        style={{ width: 'auto', minHeight: 38 }}
                        value={item.status}
                        onChange={(e) => updateStatus(item.scheme_id, e.target.value)}
                        aria-label="Application status"
                      >
                        <option value="Interested">Interested</option>
                        <option value="Preparing documents">Preparing documents</option>
                        <option value="Applied">Applied</option>
                      </select>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => removeScheme(item.scheme_id)}
                      aria-label="Remove saved scheme"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>
                    Document Checklist ({checkedCount}/{docs.length} ready)
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {docs.map((d) => {
                      const checked = item.checked_documents.includes(d.id);
                      return (
                        <label key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDoc(item.scheme_id, d.id, item.checked_documents)}
                            style={{ width: 18, height: 18 }}
                          />
                          <span>
                            <strong>Step {d.step}:</strong> {d.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="no-print" style={{ marginTop: 12, display: 'flex', gap: 10 }}>
                  <a href={s.official_apply_url} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                    <ExternalLink size={14} /> {t('officialApply')}
                  </a>
                  <Link to={`/schemes/${s.id}`} className="btn btn-secondary btn-sm">
                    Risk Check & Details
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
