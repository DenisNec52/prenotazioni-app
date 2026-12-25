/** Specchio ad arco da salone con scintille dietro la prima schermata. Solo decorazione: nascosto agli screen reader. */
const SCINTILLE = [
  { top: '12%', left: '18%', d: '0s', s: 4 },
  { top: '28%', left: '70%', d: '1.1s', s: 3 },
  { top: '8%', left: '58%', d: '2s', s: 3 },
  { top: '46%', left: '10%', d: '0.6s', s: 3 },
  { top: '60%', left: '80%', d: '2.6s', s: 4 },
  { top: '38%', left: '44%', d: '1.7s', s: 2 },
]

// Crea il componente per il decoro visivo del salone, nascosto agli screen reader.
export function DecoroSalone() {
  return (
    <div className="decoro-hero" aria-hidden="true">
      <svg viewBox="0 0 200 260" className="decoro-salone-svg" fill="none">
        <defs>
          <linearGradient id="salone-filo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--color-terra)" />
            <stop offset="1" stopColor="currentColor" />
          </linearGradient>
        </defs>
        <path d="M30 250V100a70 70 0 0 1 140 0v150z" stroke="url(#salone-filo)" strokeWidth="3" />
        <path d="M44 240V102a56 56 0 0 1 112 0v138z" stroke="url(#salone-filo)" strokeWidth="1" opacity=".6" />
        <path d="M70 120a30 30 0 0 1 30-30" stroke="url(#salone-filo)" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      </svg>
      {SCINTILLE.map((s, i) => (
        <span
          key={i}
          className="scintilla"
          style={{ top: s.top, left: s.left, width: s.s, height: s.s, animationDelay: s.d }}
        />
      ))}
    </div>
  )
}
