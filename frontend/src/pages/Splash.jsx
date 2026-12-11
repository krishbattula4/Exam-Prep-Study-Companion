// Splash.jsx — dark deep-blue intro, 6-7 seconds, graduation caps
import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";

const DURATION = 6600; // 6.6 seconds total
const FADE_AT  = 6000; // start fade at 6s

function makeCaps() {
  const emojis = ["🎓","🎓","🎓","📖","✏️","🎓","🏆","🎓"];
  return Array.from({ length: 24 }, (_, i) => ({
    id:    i,
    emoji: emojis[i % emojis.length],
    left:  `${(i * 4.25 + 1.5) % 100}%`,
    size:  `${18 + (i % 5) * 7}px`,
    dur:   `${7 + (i % 6) * 1.3}s`,
    delay: `${-(i * 0.45) % 6}s`,   // negative delay = already mid-fall on load
    blur:  i % 4 === 0 ? "blur(1px)" : "none",
  }));
}

export default function Splash() {
  const navigate  = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const caps      = useMemo(makeCaps, []);

  useEffect(() => {
    const t1 = setTimeout(() => setLeaving(true), FADE_AT);
    const t2 = setTimeout(() => navigate("/login"),  DURATION);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [navigate]);

  return (
    <div className={`splash${leaving ? " splash-exit" : ""}`}>

      {/* Star-field grid overlay for depth */}
      <div className="splash-grid" />

      {/* Falling caps */}
      <div className="cap-field" aria-hidden="true">
        {caps.map(c => (
          <span key={c.id} className="cap" style={{
            left:              c.left,
            fontSize:          c.size,
            animationDuration: c.dur,
            animationDelay:    c.delay,
            filter:            c.blur,
          }}>{c.emoji}</span>
        ))}
      </div>

      {/* Central content */}
      <div className="splash-content">
        <div className="splash-emblem">
          <span className="splash-emblem-icon">🎓</span>
          <div className="splash-emblem-ring" />
          <div className="splash-emblem-ring splash-emblem-ring-2" />
        </div>

        <h1 className="splash-title">
          <span className="splash-title-main">ExamPrep</span>
          <span className="splash-title-sub">Study Companion</span>
        </h1>

        <p className="splash-tagline">Where Preparation Meets Precision</p>

        <div className="splash-divider">
          <span /><span className="splash-divider-dot" /><span />
        </div>

        {/* Progress track */}
        <div className="splash-bar">
          <div className="splash-bar-fill" style={{ animationDuration: `${FADE_AT}ms` }} />
        </div>
        <p className="splash-loading-text">Loading your workspace…</p>
      </div>
    </div>
  );
}
