import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, X, Send, Trash2, ExternalLink, AlertCircle } from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';

const SUGGESTED_PROMPTS = {
  en: [
    'Explain this scheme simply.',
    'Why did this match my answers?',
    'What documents do I need?',
    'What should I do next?',
  ],
  hi: [
    'इस योजना को सरल भाषा में समझाएं।',
    'यह योजना मेरे उत्तरों से क्यों मेल खाती है?',
    'मुझे कौन से दस्तावेज़ चाहिए?',
    'मुझे आगे क्या करना चाहिए?',
  ],
  mr: [
    'ही योजना सोप्या भाषेत समजावून सांगा.',
    'ही योजना माझ्या उत्तरांशी का जुळली?',
    'मला कोणती कागदपत्रे लागतील?',
    'मी पुढे काय करावे?',
  ],
};

const AI_NOTICE = {
  en: 'You are chatting with an AI assistant. Chat history is not saved. Eligibility is guidance only — confirm details on the official source.',
  hi: 'आप एक AI सहायक से बात कर रहे हैं। चैट इतिहास सहेजा नहीं जाता। पात्रता केवल मार्गदर्शन है — आधिकारिक स्रोत पर पुष्टि करें।',
  mr: 'तुम्ही AI सहाय्यकाशी बोलत आहात. चॅट इतिहास जतन केला जात नाही. पात्रता फक्त मार्गदर्शन आहे — अधिकृत स्रोतावर खात्री करा.',
};

export default function ChatbotDrawer({ open, onClose, schemeId = null, schemeName = null }) {
  const { lang, profileAnswers } = useApp();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [includeProfile, setIncludeProfile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && open) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sendMessage = async (textToSend) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || loading) return;
    setError('');

    const userMsg = { role: 'user', text: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textToSend) setInput('');
    setLoading(true);

    try {
      const res = await api.chat({
        message: trimmed,
        scheme_id: schemeId,
        lang,
        include_profile: includeProfile,
        profile: includeProfile ? profileAnswers : null,
        history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          referenced_schemes: res.referenced_schemes || [],
        },
      ]);
    } catch (err) {
      setError(err.message || 'Unable to reach assistant right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const prompts = SUGGESTED_PROMPTS[lang] || SUGGESTED_PROMPTS.en;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="SchemeSetu AI Help Assistant"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.55)',
        zIndex: 60,
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'stretch',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 460,
          background: 'var(--surface)',
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          boxShadow: '-4px 0 24px rgba(15, 23, 42, 0.2)',
        }}
      >
        <div
          style={{
            padding: '14px 16px',
            background: '#0f766e',
            color: '#fff',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bot size={20} />
            <div>
              <div style={{ fontWeight: 700 }}>SchemeSetu AI Help</div>
              {schemeName && <div style={{ fontSize: '0.8rem', opacity: 0.9 }}>{schemeName}</div>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}
              onClick={() => { setMessages([]); setError(''); }}
              aria-label="Clear conversation"
              title="Clear conversation"
            >
              <Trash2 size={15} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}
              onClick={onClose}
              aria-label="Close AI assistant"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="banner banner-info" style={{ margin: '10px 12px 0', fontSize: '0.84rem', padding: '8px 12px' }}>
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{AI_NOTICE[lang] || AI_NOTICE.en}</span>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 14px',
            fontSize: '0.85rem',
            borderBottom: '1px solid var(--border)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={includeProfile}
            onChange={(e) => setIncludeProfile(e.target.checked)}
            style={{ width: 16, height: 16 }}
          />
          <span>Share my anonymous questionnaire answers so AI can explain matches</span>
        </label>

        <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {messages.length === 0 && (
            <div>
              <p style={{ color: 'var(--text-muted)', marginTop: 0, fontSize: '0.92rem' }}>
                Ask a question or pick a prompt below. Never share Aadhaar, passwords, OTPs, or bank details here.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {prompts.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                    onClick={() => sendMessage(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, idx) => (
            <div
              key={idx}
              style={{
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '90%',
                padding: '10px 12px',
                borderRadius: 12,
                background: m.role === 'user' ? 'var(--primary)' : 'var(--surface-alt)',
                color: m.role === 'user' ? '#fff' : 'var(--text)',
                whiteSpace: 'pre-wrap',
                fontSize: '0.94rem',
              }}
            >
              <div>{m.text}</div>
              {m.referenced_schemes?.length > 0 && (
                <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {m.referenced_schemes.map((rs) => (
                    <div key={rs.id} style={{ fontSize: '0.82rem', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <Link to={`/schemes/${rs.id}`} onClick={onClose}>Open {rs.name}</Link>
                      <a href={rs.official_source_url} target="_blank" rel="noreferrer">
                        Official source <ExternalLink size={11} />
                      </a>
                    </div>
                  ))}
                  <div style={{ fontSize: '0.82rem', display: 'flex', gap: 10 }}>
                    <Link to="/my-schemes" onClick={onClose}>Go to My Schemes Checklist</Link>
                    <Link to="/help" onClick={onClose}>Help Page</Link>
                  </div>
                </div>
              )}
            </div>
          ))}

          {loading && <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Thinking...</div>}
          {error && <div className="banner banner-error" style={{ marginBottom: 0 }}>{error}</div>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          style={{
            padding: 12,
            borderTop: '1px solid var(--border)',
            display: 'flex',
            gap: 8,
          }}
        >
          <input
            className="input"
            value={input}
            maxLength={600}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask in English, Hindi, or Marathi..."
            aria-label="Chat message"
          />
          <button type="submit" className="btn btn-primary" disabled={loading || !input.trim()} aria-label="Send message">
            <Send size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}
