/** Palo del barbiere dietro la prima schermata: le righe scorrono (animazione in index.css). Solo decorazione. */
export function DecoroBarbiere() {
  return (
    <div className="decoro-hero" aria-hidden="true">
      <svg viewBox="0 0 80 240" className="decoro-barbiere-svg">
        <defs>
          <clipPath id="palo-vetro">
            <rect x="18" y="30" width="44" height="180" rx="4" />
          </clipPath>
        </defs>
        <g clipPath="url(#palo-vetro)">
          <rect x="18" y="-60" width="44" height="360" fill="#f3ede1" />
          <g className="palo-righe">
            {Array.from({ length: 10 }, (_, i) => {
              const y = -60 + i * 36
              return (
                <g key={i}>
                  <path d={`M18 ${y}l44 22v14l-44 -22z`} fill="#b3261e" />
                  <path d={`M18 ${y + 18}l44 22v14l-44 -22z`} fill="#2f6fb0" />
                </g>
              )
            })}
          </g>
          <rect x="22" y="30" width="6" height="180" fill="#fff" opacity=".35" />
        </g>
        <rect x="14" y="14" width="52" height="18" rx="3" fill="currentColor" />
        <rect x="14" y="208" width="52" height="18" rx="3" fill="currentColor" />
        <rect x="18" y="30" width="44" height="180" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </div>
  )
}
