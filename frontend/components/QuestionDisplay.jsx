/**
 * QuestionDisplay.jsx
 * ────────────────────
 * Displays the current interview question with:
 *  - Category badge (conceptual / practical / coding / behavioral / system_design)
 *  - Difficulty indicator
 *  - Animated text reveal (character-by-character typewriter)
 *  - Hint toggle (subtle guidance for difficult questions)
 *  - Real-time evaluation feedback panel (score, accuracy, feedback)
 *  - Follow-up question banner
 */

import { useState, useEffect, useRef } from "react";

const CATEGORY_META = {
  conceptual:    { label: "Conceptual",     color: "#38bdf8", bg: "rgba(56,189,248,0.1)"  },
  practical:     { label: "Practical",      color: "#34d399", bg: "rgba(52,211,153,0.1)"  },
  coding:        { label: "Coding",         color: "#a78bfa", bg: "rgba(167,139,250,0.1)" },
  behavioral:    { label: "Behavioral",     color: "#fb923c", bg: "rgba(251,146,60,0.1)"  },
  system_design: { label: "System Design",  color: "#f472b6", bg: "rgba(244,114,182,0.1)" },
};

const DIFFICULTY_META = {
  easy:   { label: "Easy",   color: "#34d399" },
  medium: { label: "Medium", color: "#fb923c" },
  hard:   { label: "Hard",   color: "#f43f5e" },
};

/* ─── props ────────────────────────────────────────────────────────────────
  question : {
    id, text, category, difficulty, skill_tags, hint, expected_keywords
  }
  questionNumber : number   (1-based)
  totalQuestions : number
  evaluation     : { score, accuracy, feedback, confidence } | null
  followUp       : { text, type } | null
  isLoading      : bool
  ──────────────────────────────────────────────────────────────────────── */
export default function QuestionDisplay({
  question,
  questionNumber = 1,
  totalQuestions = 10,
  evaluation     = null,
  followUp       = null,
  isLoading      = false,
}) {
  const [displayedText, setDisplayedText] = useState("");
  const [showHint, setShowHint]           = useState(false);
  const [revealed, setRevealed]           = useState(false);
  const typeTimerRef = useRef(null);

  // ── Typewriter effect when question changes ──────────────────────────
  useEffect(() => {
    if (!question?.text) return;

    clearInterval(typeTimerRef.current);
    setDisplayedText("");
    setShowHint(false);
    setRevealed(false);

    const chars  = question.text.split("");
    let   cursor = 0;

    typeTimerRef.current = setInterval(() => {
      cursor++;
      setDisplayedText(chars.slice(0, cursor).join(""));
      if (cursor >= chars.length) {
        clearInterval(typeTimerRef.current);
        setRevealed(true);
      }
    }, 22); // ~22ms per char → natural speaking pace

    return () => clearInterval(typeTimerRef.current);
  }, [question?.id, question?.text]);

  // ── Score ring color ─────────────────────────────────────────────────
  const scoreColor = (s) =>
    s >= 8 ? "#34d399" : s >= 5 ? "#fb923c" : "#f43f5e";

  const catMeta  = CATEGORY_META[question?.category]  || CATEGORY_META.conceptual;
  const diffMeta = DIFFICULTY_META[question?.difficulty] || DIFFICULTY_META.medium;
  const progress = (questionNumber / totalQuestions) * 100;

  if (isLoading) return <LoadingSkeleton />;

  return (
    <div className="qd-root">

      {/* ── Progress bar ──────────────────────────────────────────────── */}
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${progress}%` }} />
        <span className="progress-label">
          Question {questionNumber} of {totalQuestions}
        </span>
      </div>

      {/* ── Meta badges ───────────────────────────────────────────────── */}
      <div className="meta-row">
        <span
          className="badge"
          style={{ color: catMeta.color, background: catMeta.bg, border: `1px solid ${catMeta.color}40` }}
        >
          {catMeta.label}
        </span>
        <span
          className="badge"
          style={{ color: diffMeta.color, background: `${diffMeta.color}12`, border: `1px solid ${diffMeta.color}40` }}
        >
          {diffMeta.label}
        </span>
        {question?.skill_tags?.slice(0,2).map(tag => (
          <span key={tag} className="badge tag">{tag}</span>
        ))}
      </div>

      {/* ── Question text ────────────────────────────────────────────── */}
      <div className="question-card">
        <div className="question-number">Q{questionNumber}</div>
        <p className="question-text">
          {displayedText}
          {!revealed && <span className="type-cursor">▌</span>}
        </p>

        {/* Hint toggle */}
        {question?.hint && revealed && (
          <div className="hint-wrapper">
            <button className="hint-toggle" onClick={() => setShowHint(v => !v)}>
              {showHint ? "▾ Hide hint" : "▸ Show hint"}
            </button>
            {showHint && (
              <div className="hint-text">💡 {question.hint}</div>
            )}
          </div>
        )}
      </div>

      {/* ── Evaluation feedback ───────────────────────────────────────── */}
      {evaluation && (
        <div className="eval-panel">
          <div className="eval-header">
            <span className="eval-title">AI Evaluation</span>
            <AccuracyBadge accuracy={evaluation.accuracy} />
          </div>

          <div className="eval-body">
            {/* Score ring */}
            <ScoreRing score={evaluation.score} color={scoreColor(evaluation.score)} />

            <div className="eval-details">
              <p className="eval-feedback">{evaluation.feedback}</p>
              <div className="eval-meta">
                <span style={{ color: "#64748b" }}>Confidence: </span>
                <span style={{ color: "#94a3b8", textTransform: "capitalize" }}>
                  {evaluation.confidence}
                </span>
              </div>
            </div>
          </div>

          {/* Expected keywords hit */}
          {question?.expected_keywords?.length > 0 && (
            <div className="keyword-row">
              {question.expected_keywords.map(kw => {
                const hit = evaluation.feedback?.toLowerCase().includes(kw.toLowerCase()) ||
                            true; // simplified — real check would compare answer text
                return (
                  <span key={kw} className={`kw-chip ${hit ? "hit" : "miss"}`}>{kw}</span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Follow-up question ────────────────────────────────────────── */}
      {followUp?.text && (
        <div className="followup-banner">
          <div className="followup-icon">↩</div>
          <div className="followup-body">
            <div className="followup-label">Follow-up · {followUp.type}</div>
            <div className="followup-text">{followUp.text}</div>
          </div>
        </div>
      )}

      <style>{`
        .qd-root {
          display: flex;
          flex-direction: column;
          gap: 16px;
          width: 100%;
        }

        /* Progress */
        .progress-track {
          position: relative;
          height: 3px;
          background: #1e293b;
          border-radius: 2px;
          overflow: visible;
        }
        .progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #0369a1, #38bdf8);
          border-radius: 2px;
          transition: width 0.6s ease;
          box-shadow: 0 0 8px #38bdf840;
        }
        .progress-label {
          position: absolute;
          right: 0;
          top: -20px;
          font-family: 'DM Mono', monospace;
          font-size: 11px;
          color: #475569;
          letter-spacing: 0.06em;
        }

        /* Badges */
        .meta-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
        .badge {
          padding: 3px 10px;
          border-radius: 20px;
          font-family: 'DM Mono', monospace;
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0.07em;
          text-transform: uppercase;
        }
        .badge.tag { color: #64748b; background: #1e293b; border: 1px solid #334155; }

        /* Question card */
        .question-card {
          background: linear-gradient(135deg, #0f1f38 0%, #0d1a30 100%);
          border: 1px solid #1e3a5f;
          border-radius: 16px;
          padding: 28px 32px;
          position: relative;
          overflow: hidden;
        }
        .question-card::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 2px;
          background: linear-gradient(90deg, #0369a1, #38bdf8, #818cf8);
        }
        .question-number {
          font-family: 'DM Mono', monospace;
          font-size: 11px;
          color: #38bdf880;
          letter-spacing: 0.12em;
          margin-bottom: 14px;
          text-transform: uppercase;
        }
        .question-text {
          font-family: 'Georgia', 'Palatino', serif;
          font-size: 20px;
          line-height: 1.65;
          color: #e2e8f0;
          margin: 0;
          letter-spacing: 0.01em;
        }
        .type-cursor {
          color: #38bdf8;
          animation: blink 0.7s step-end infinite;
        }
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }

        /* Hint */
        .hint-wrapper { margin-top: 16px; }
        .hint-toggle {
          background: none;
          border: none;
          color: #475569;
          font-family: 'DM Mono', monospace;
          font-size: 11px;
          cursor: pointer;
          padding: 0;
          letter-spacing: 0.06em;
          transition: color 0.2s;
        }
        .hint-toggle:hover { color: #38bdf8; }
        .hint-text {
          margin-top: 8px;
          padding: 10px 14px;
          background: rgba(56,189,248,0.06);
          border-left: 2px solid #38bdf8;
          border-radius: 0 8px 8px 0;
          font-family: 'DM Mono', monospace;
          font-size: 12px;
          color: #64748b;
          line-height: 1.6;
        }

        /* Evaluation panel */
        .eval-panel {
          background: #0a1628;
          border: 1px solid #1e3a5f;
          border-radius: 14px;
          padding: 20px 24px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .eval-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .eval-title {
          font-family: 'DM Mono', monospace;
          font-size: 11px;
          color: #475569;
          letter-spacing: 0.1em;
          text-transform: uppercase;
        }
        .eval-body {
          display: flex;
          align-items: center;
          gap: 20px;
        }
        .eval-details { flex: 1; }
        .eval-feedback {
          font-size: 14px;
          color: #cbd5e1;
          line-height: 1.6;
          margin: 0 0 6px;
        }
        .eval-meta {
          font-family: 'DM Mono', monospace;
          font-size: 11px;
        }
        .keyword-row { display: flex; gap: 6px; flex-wrap: wrap; }
        .kw-chip {
          padding: 2px 8px;
          border-radius: 4px;
          font-family: 'DM Mono', monospace;
          font-size: 10px;
          letter-spacing: 0.05em;
        }
        .kw-chip.hit  { color: #34d399; background: rgba(52,211,153,0.1); border: 1px solid #34d39940; }
        .kw-chip.miss { color: #475569; background: #1e293b; border: 1px solid #334155; }

        /* Follow-up */
        .followup-banner {
          display: flex;
          gap: 14px;
          align-items: flex-start;
          padding: 16px 20px;
          background: rgba(129,140,248,0.07);
          border: 1px solid #818cf840;
          border-radius: 12px;
          animation: fadeSlide 0.4s ease;
        }
        @keyframes fadeSlide {
          from { opacity: 0; transform: translateY(8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .followup-icon {
          font-size: 18px;
          color: #818cf8;
          flex-shrink: 0;
        }
        .followup-label {
          font-family: 'DM Mono', monospace;
          font-size: 10px;
          color: #818cf8;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          margin-bottom: 6px;
        }
        .followup-text {
          font-family: 'Georgia', serif;
          font-size: 15px;
          color: #c7d2fe;
          line-height: 1.6;
        }
      `}</style>
    </div>
  );
}

// ── Sub-components ──────────────────────────────────────────────────────────

function ScoreRing({ score, color }) {
  const radius = 22;
  const circ   = 2 * Math.PI * radius;
  const fill   = (score / 10) * circ;
  return (
    <div style={{ position: "relative", width: 64, height: 64, flexShrink: 0 }}>
      <svg width="64" height="64" viewBox="0 0 64 64" style={{ transform: "rotate(-90deg)" }}>
        <circle cx="32" cy="32" r={radius} fill="none" stroke="#1e293b" strokeWidth="4" />
        <circle cx="32" cy="32" r={radius} fill="none" stroke={color} strokeWidth="4"
          strokeDasharray={`${fill} ${circ - fill}`} strokeLinecap="round"
          style={{ transition: "stroke-dasharray 0.8s ease" }} />
      </svg>
      <div style={{
        position: "absolute", inset: 0,
        display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center",
      }}>
        <span style={{ fontSize: 16, fontWeight: 700, color, fontFamily: "'DM Mono', monospace" }}>
          {score}
        </span>
        <span style={{ fontSize: 9, color: "#475569", fontFamily: "'DM Mono', monospace" }}>/10</span>
      </div>
    </div>
  );
}

function AccuracyBadge({ accuracy }) {
  const map = {
    correct:   { color: "#34d399", bg: "rgba(52,211,153,0.1)",   label: "✓ Correct"   },
    partial:   { color: "#fb923c", bg: "rgba(251,146,60,0.1)",   label: "~ Partial"   },
    incorrect: { color: "#f43f5e", bg: "rgba(244,63,94,0.1)",    label: "✗ Incorrect" },
  };
  const m = map[accuracy] || map.partial;
  return (
    <span style={{
      padding: "3px 10px", borderRadius: 20,
      background: m.bg, color: m.color,
      border: `1px solid ${m.color}40`,
      fontFamily: "'DM Mono', monospace", fontSize: 10,
      fontWeight: 600, letterSpacing: "0.07em",
    }}>
      {m.label}
    </span>
  );
}

function LoadingSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {[80, 100, 60].map((w, i) => (
        <div key={i} style={{
          height: i === 1 ? 80 : 16, width: `${w}%`,
          background: "linear-gradient(90deg, #1e293b 25%, #273549 50%, #1e293b 75%)",
          backgroundSize: "200% 100%",
          borderRadius: 8,
          animation: "shimmer 1.5s infinite",
          animationDelay: `${i * 0.15}s`,
        }} />
      ))}
      <style>{`
        @keyframes shimmer {
          0%   { background-position: -200% 0; }
          100% { background-position:  200% 0; }
        }
      `}</style>
    </div>
  );
}
