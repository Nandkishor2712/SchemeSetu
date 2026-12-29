import React from 'react';

export default function SplashScreen({
  leaving,
  statusText,
  completedSteps,
  totalSteps,
  isIndeterminate,
  error,
  onRetry,
}) {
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
          <rect x="14" y="34" width="8" height="22" rx="2" fill="#2dd4bf" />
          <rect x="90" y="34" width="8" height="22" rx="2" fill="#2dd4bf" />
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
          <path
            d="M8 38 L104 38"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
            className="splash-bridge-deck"
          />
          <circle cx="56" cy="28" r="4" fill="#fbbf24" />
        </svg>

        <h1 style={{ margin: 0, fontSize: '1.9rem', letterSpacing: '-0.02em', color: '#ffffff' }}>
          SchemeSetu
        </h1>
        <p style={{ margin: 0, color: '#cbd5e1', fontSize: '1rem' }}>
          Find support. Know your next step.
        </p>

        <div
          className="splash-progress-track"
          role="progressbar"
          aria-label="Startup progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={isIndeterminate && !error ? undefined : pct}
          aria-valuetext={`${statusText} (${pct}%)`}
        >
          <div className="splash-progress-fill" style={{ width: `${pct}%` }} />
          {isIndeterminate && !error && <div className="splash-progress-indeterminate" aria-hidden="true" />}
        </div>

        {error ? (
          <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
            <div style={{ color: '#fecaca', fontSize: '0.92rem' }}>{error}</div>
            <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
              Retry
            </button>
          </div>
        ) : (
          <span style={{ fontSize: '0.84rem', color: '#94a3b8' }}>
            {statusText} · {isIndeterminate ? 'Working...' : `${pct}%`}
          </span>
        )}
      </div>
    </div>
  );
}
