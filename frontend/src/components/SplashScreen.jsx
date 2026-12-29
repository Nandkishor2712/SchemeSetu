import React from 'react';

export default function SplashScreen({ leaving, statusText, completedSteps, totalSteps, error, onRetry }) {
  const pct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

  return (
    <div
      className={`splash-overlay ${leaving ? 'splash-leaving' : ''}`}
      role={error ? 'alert' : 'status'}
      aria-live="polite"
      aria-label="SchemeSetu application startup"
    >
      <div className="splash-card">
        <svg
          width="112"
          height="64"
          viewBox="0 0 112 64"
          fill="none"
          aria-hidden="true"
        >
          {/* Left & Right Pillars */}
          <rect x="14" y="34" width="8" height="22" rx="2" fill="#2dd4bf" />
          <rect x="90" y="34" width="8" height="22" rx="2" fill="#2dd4bf" />
          {/* Bridge Arches Forming from Both Sides */}
          <path
            d="M18 36 C28 14, 44 14, 56 28"
            stroke="#5eead4"
            strokeWidth="4"
            strokeLinecap="round"
            className="splash-bridge-left"
          />
          <path
            d="M94 36 C84 14, 68 14, 56 28"
            stroke="#5eead4"
            strokeWidth="4"
            strokeLinecap="round"
            className="splash-bridge-right"
          />
          {/* Connecting Deck */}
          <path
            d="M8 38 L104 38"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
            className="splash-bridge-deck"
          />
          {/* Center Keystone */}
          <circle cx="56" cy="28" r="4" fill="#fbbf24" />
        </svg>

        <h1 style={{ margin: 0, fontSize: '1.9rem', letterSpacing: '-0.02em', color: '#ffffff' }}>
          SchemeSetu
        </h1>
        <p style={{ margin: 0, color: '#cbd5e1', fontSize: '1rem' }}>
          Find support. Know your next step.
        </p>

        {error ? (
          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
            <div style={{ color: '#fecaca', fontSize: '0.92rem' }}>{error}</div>
            <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
              Retry
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <div className="splash-progress-track" aria-hidden="true">
              <div className="splash-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <span style={{ fontSize: '0.84rem', color: '#94a3b8' }}>
              {statusText} ({completedSteps}/{totalSteps})
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
