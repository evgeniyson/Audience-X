/** Декоративный фон главного экрана: парящие «стеклянные» пузыри разных размеров. */
const BUBBLES: Array<[number, number, number, string, number]> = [
  // x%, y%, радиус (px), цвет, длительность анимации (с)
  [14, 22, 120, '#e24d8b', 26],
  [80, 18, 90, '#338ced', 31],
  [68, 72, 150, '#9887ef', 34],
  [22, 78, 80, '#d28e05', 28],
  [50, 48, 60, '#00a888', 24],
  [90, 52, 46, '#e24d8b', 22],
  [8, 50, 38, '#338ced', 20],
  [38, 12, 34, '#9887ef', 19],
  [58, 30, 28, '#d28e05', 18],
  [33, 60, 24, '#e24d8b', 17],
]

export function BubblesBackdrop() {
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      <style>{`
        @keyframes ax-float { 0%,100% { transform: translate(0,0) scale(1) } 50% { transform: translate(var(--dx), var(--dy)) scale(1.06) } }
      `}</style>
      {BUBBLES.map(([x, y, r, c, t], k) => (
        <div
          key={k}
          className="absolute rounded-full"
          style={
            {
              left: `${x}%`,
              top: `${y}%`,
              width: r * 2,
              height: r * 2,
              marginLeft: -r,
              marginTop: -r,
              background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.35), ${c}33 22%, ${c}14 55%, transparent 72%)`,
              border: `1px solid ${c}55`,
              boxShadow: `0 0 ${r * 0.6}px ${c}22, inset 0 0 ${r * 0.4}px ${c}22`,
              animation: `ax-float ${t}s ease-in-out ${-k * 2.3}s infinite`,
              '--dx': `${(k % 2 ? 1 : -1) * (10 + (k % 4) * 6)}px`,
              '--dy': `${(k % 3 ? -1 : 1) * (14 + (k % 5) * 5)}px`,
            } as React.CSSProperties
          }
        >
          {r > 70 && (
            <>
              <div className="absolute rounded-full" style={{ left: '18%', top: '30%', width: r * 0.7, height: r * 0.7, border: `1px solid ${c}44`, background: `${c}10` }} />
              <div className="absolute rounded-full" style={{ left: '55%', top: '45%', width: r * 0.5, height: r * 0.5, border: `1px solid ${c}44`, background: `${c}10` }} />
            </>
          )}
        </div>
      ))}
    </div>
  )
}
