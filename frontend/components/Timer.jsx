/**
 * Timer.jsx
 * ──────────
 * Countdown timer component:
 *  - SVG arc progress ring
 *  - Color phases: green → amber → red (last 5 min)
 *  - Pulse animation when time is critical
 *  - onTimeUp callback when reaches zero
 *  - Pause / resume support
 */

import { useState, useEffect, useRef, useCallback } from "react";

/* ─── props ──────────────────────────────────────────────────────────────
  durationMinutes : number  (default 25)
  onTimeUp        : () => void
  onTick          : (secondsRemaining: number) => void
  isPaused        : bool
  ──────────────────────────────────────────────────────────────────────── */
export default function Timer({
  durationMinutes = 25,
  onTimeUp,
  onTick,
  isPaused = false,
}) {
  const totalSeconds = durationMinutes * 60;
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const [started, setStarted]         = useState(false);
  const intervalRef = useRef(null);

  // Auto-start on mount
  useEffect(() => {
    setStarted(true);
  }, []);

  // Countdown tick
  useEffect(() => {
    if (!started || isPaused) {
      clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = setInterval(() => {
      setSecondsLeft(prev => {
        const next = prev - 1;
        onTick?.(next);
        if (next <= 0) {
          clearInterval(intervalRef.current);
          onTimeUp?.();
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(intervalRef.current);
  }, [started, isPaused, onTick, onTimeUp]);

  // ── Derived values ────────────────────────────────────────────────
  const pct    = secondsLeft / totalSeconds;            // 0–1
  const mins   = Math.floor(secondsLeft / 60);
  const secs   = secondsLeft % 60;
  const timeStr = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  // Phase coloring
  const phase =
    secondsLeft > totalSeconds * 0.5  ? "safe"     :  // > 50%  → teal
    secondsLeft > totalSeconds * 0.25 ? "warning"  :  // > 25%  → amber
    secondsLeft > 60                  ? "critical" :  // > 1min → orange
                                        "danger";      // ≤ 1min → red

  const COLORS = {
    safe:     { stroke: "#34d399", text: "#34d399", glow: "rgba(52,211,153,0.3)"  },
    warning:  { stroke: "#fb923c", text: "#fb923c", glow: "rgba(251,146,60,0.3)"  },
    critical: { stroke: "#f97316", text: "#f97316", glow: "rgba(249,115,22,0.3)"  },
    danger:   { stroke: "#f43f5e", text: "#f43f5e", glow: "rgba(244,63,94,0.4)"   },
  };
  const col = COLORS[phase];

  // SVG arc math
  const R    = 38;
  const CIRC = 2 * Math.PI * R;
  const dash = pct * CIRC;

  const phaseLabel =
    phase === "safe"     ? "On Track"       :
    phase === "warning"  ? "Midway"          :
    phase === "critical" ? "Running Low"     :
                           "Almost Over!";

  return (
    <div className={`timer-root ${phase === "danger" ? "danger-pulse" : ""}`}>

      {/* SVG arc ring */}
      <div className="ring-wrapper" style={{ "--glow": col.glow }}>
        <svg width="96" height="96" viewBox="0 0 96 96">
          {/* Track */}
          <circle cx="48" cy="48" r={R} fill="none" stroke="#1e293b" strokeWidth="5" />
          {/* Progress arc */}
          <circle
            cx="48" cy="48" r={R}
            fill="none"
            stroke={col.stroke}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${CIRC - dash}`}
            transform="rotate(-90 48 48)"
            style={{ transition: "stroke-dasharray 0.9s linear, stroke 0.5s ease" }}
          />
          {/* Tick marks every 5 min */}
          {Array.from({ length: durationMinutes }).map((_, i) => {
            if (i % 5 !== 0) return null;
            const angle = (i / durationMinutes) * 360 - 90;
            const rad   = (angle * Math.PI) / 180;
            const x1 = 48 + (R - 7) * Math.cos(rad);
            const y1 = 48 + (R - 7) * Math.sin(rad);
            const x2 = 48 + (R - 3) * Math.cos(rad);
            const y2 = 48 + (R - 3) * Math.sin(rad);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1e293b" strokeWidth="1.5" />;
          })}
        </svg>

        {/* Time display inside ring */}
        <div className="ring-center">
          <span className="time-text" style={{ color: col.text }}>{timeStr}</span>
          <span className="time-unit">remaining</span>
        </div>
      </div>

      {/* Phase label */}
      <div className="phase-badge" style={{ color: col.text, borderColor: `${col.stroke}40`, background: `${col.stroke}0d` }}>
        {phaseLabel}
      </div>

      {/* Segment labels */}
      <div className="segment-row">
        <SegmentDot color="#34d399" label="Warm Up" />
        <SegmentDot color="#38bdf8" label="Core"    />
        <SegmentDot color="#818cf8" label="Deep Dive" />
      </div>

      <style>{`
        .timer-root {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          user-select: none;
        }
        .ring-wrapper {
          position: relative;
          width: 96px;
          height: 96px;
          filter: drop-shadow(0 0 8px var(--glow));
        }
        .ring-center {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }
        .time-text {
          font-family: 'DM Mono', 'Courier New', monospace;
          font-size: 18px;
          font-weight: 700;
          letter-spacing: 0.05em;
          line-height: 1;
          transition: color 0.5s ease;
        }
        .time-unit {
          font-family: 'DM Mono', monospace;
          font-size: 8px;
          color: #475569;
          letter-spacing: 0.08em;
          margin-top: 2px;
        }
        .phase-badge {
          font-family: 'DM Mono', monospace;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          padding: 3px 10px;
          border-radius: 20px;
          border: 1px solid;
          transition: all 0.4s ease;
        }
        .segment-row {
          display: flex;
          gap: 10px;
          align-items: center;
        }
        .danger-pulse {
          animation: timerPulse 0.8s ease-in-out infinite;
        }
        @keyframes timerPulse {
          0%, 100% { transform: scale(1); }
          50%       { transform: scale(1.03); }
        }
      `}</style>
    </div>
  );
}

function SegmentDot({ color, label }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
      <div style={{ width: 6, height: 6, borderRadius: "50%", background: color }} />
      <span style={{
        fontFamily: "'DM Mono', monospace",
        fontSize: 9,
        color: "#475569",
        letterSpacing: "0.06em",
      }}>
        {label}
      </span>
    </div>
  );
}
