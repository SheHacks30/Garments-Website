export default function BrandLogo({ tone = 'dark', compact = false, className = '' }) {
  return (
    <span className={`brand-logo brand-logo--${tone} ${compact ? 'brand-logo--compact' : ''} ${className}`} aria-label="Automora Atelier — Bombay">
      <span className="brand-logo__mark" aria-hidden="true">
        <svg viewBox="0 0 64 64" role="presentation">
          <circle cx="32" cy="32" r="29.2" fill="none" stroke="currentColor" strokeWidth="0.9" opacity="0.5" />
          <path d="M18.4 46.6 32 16.1l13.6 30.5" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinejoin="miter" strokeLinecap="square" />
          <path d="M24.1 35.5h14" fill="none" stroke="var(--logo-gold, #b89a68)" strokeWidth="1.15" strokeLinecap="round" />
          <path d="M38.3 36.6c3.6-3 5.7-6.4 6.4-10.4" fill="none" stroke="var(--logo-gold, #b89a68)" strokeWidth="0.95" strokeLinecap="round" />
          <circle cx="44.9" cy="25.6" r="1.25" fill="var(--logo-gold, #b89a68)" />
        </svg>
      </span>
      {compact ? null : (
        <span className="brand-logo__type">
          <strong>AUTOMORA</strong>
          <small>ATELIER <i>·</i> BOMBAY</small>
        </span>
      )}
    </span>
  );
}
