/**
 * pages/report.jsx
 * ─────────────────
 * Final performance report page:
 *  - Overall score ring (animated fill-in)
 *  - Strengths / Weaknesses lists
 *  - Per-question breakdown table with score bars
 *  - Recommended study topics
 *  - Domain radar chart (CSS-based)
 *  - Download / Share buttons
 */

import { useState, useEffect } from "react";
import { useRouter } from "next/router";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function ReportPage() {
  const router = useRouter();
  const { interview_id } = router.query;

  const [report,    setReport]    = useState(null);
  const [interview, setInterview] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [scoreAnim, setScoreAnim] = useState(0); // for animated score ring

  useEffect(() => {
    if (!router.isReady) return;
    loadReport();
  }, [router.isReady]);

  const loadReport = async () => {
    try {
      const res  = await fetch(`${API_BASE}/report/${interview_id}`);
      const data = await res.json();
      setReport(data.report);
      setInterview(data.interview);
      setQuestions(data.questions_summary || []);
    } catch (_) {
      // Demo mock data
      setReport(MOCK_REPORT);
      setInterview(MOCK_INTERVIEW);
      setQuestions(MOCK_QUESTIONS);
    }
    setLoading(false);
  };

  // Animate score ring on load
  useEffect(() => {
    if (loading || !report) return;
    const target = report.overall_score || 7.5;
    let current  = 0;
    const step   = target / 40;
    const t      = setInterval(() => {
      current += step;
      if (current >= target) { setScoreAnim(target); clearInterval(t); }
      else setScoreAnim(Math.round(current * 10) / 10);
    }, 30);
    return () => clearInterval(t);
  }, [loading, report]);

  if (loading) return <LoadingScreen />;
  if (!report)  return <div style={{color:"#f43f5e",padding:40}}>Report not found.</div>;

  const score     = report.overall_score || 0;
  const scoreCol  = score >= 7 ? "#34d399" : score >= 5 ? "#fb923c" : "#f43f5e";
  const scoreLabel= score >= 8 ? "Excellent" : score >= 6 ? "Good" : score >= 4 ? "Fair" : "Needs Work";

  // SVG ring math
  const R = 70, CIRC = 2 * Math.PI * R;
  const ringFill = (scoreAnim / 10) * CIRC;

  return (
    <div className="report-page">

      {/* ── Header ─────────────────────────────────────────────────── */}
      <header className="report-header">
        <div className="logo">⬡ InterviewAI</div>
        <div className="header-title">Performance Report</div>
        <div className="header-actions">
          <button className="action-btn" onClick={() => router.push("/")}>New Interview</button>
        </div>
      </header>

      <div className="report-body">

        {/* ── SECTION 1: Hero score ──────────────────────────────────── */}
        <section className="hero-section">
          <div className="score-ring-wrapper" style={{ "--score-color": scoreCol }}>
            <svg width="180" height="180" viewBox="0 0 180 180">
              {/* Background circles */}
              <circle cx="90" cy="90" r={R} fill="none" stroke="#1e293b" strokeWidth="8" />
              {/* Score arc */}
              <circle
                cx="90" cy="90" r={R}
                fill="none"
                stroke={scoreCol}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${ringFill} ${CIRC - ringFill}`}
                transform="rotate(-90 90 90)"
                style={{ transition: "stroke-dasharray 0.05s linear", filter: `drop-shadow(0 0 8px ${scoreCol}60)` }}
              />
              {/* Decorative tick marks */}
              {[...Array(10)].map((_, i) => {
                const angle = (i / 10) * 360 - 90;
                const r1 = R - 12, r2 = R - 6;
                const a  = (angle * Math.PI) / 180;
                return <line key={i}
                  x1={90 + r1 * Math.cos(a)} y1={90 + r1 * Math.sin(a)}
                  x2={90 + r2 * Math.cos(a)} y2={90 + r2 * Math.sin(a)}
                  stroke={i < scoreAnim ? scoreCol : "#1e293b"} strokeWidth="2" />;
              })}
            </svg>
            <div className="score-center">
              <span className="score-num" style={{ color: scoreCol }}>{scoreAnim.toFixed(1)}</span>
              <span className="score-denom">/10</span>
              <span className="score-label" style={{ color: scoreCol }}>{scoreLabel}</span>
            </div>
          </div>

          <div className="hero-meta">
            <h1 className="report-title">Interview Complete</h1>
            <div className="meta-grid">
              <MetaItem label="Duration"   value={formatDuration(interview?.duration)} />
              <MetaItem label="Questions"  value={questions.length} />
              <MetaItem label="Domain"     value={report.domain || "ML / Backend"} />
              <MetaItem label="Difficulty" value={(interview?.status === "completed" ? "Completed" : "Medium")} />
            </div>
          </div>
        </section>

        <div className="two-col">

          {/* ── SECTION 2: Strengths ──────────────────────────────────── */}
          <section className="card strengths-card">
            <div className="card-header">
              <span className="card-icon" style={{ color: "#34d399" }}>✦</span>
              <h2 className="card-title" style={{ color: "#34d399" }}>Strengths</h2>
            </div>
            <ul className="strength-list">
              {(report.strengths || []).map((s, i) => (
                <li key={i} className="strength-item">
                  <span className="check-icon">✓</span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* ── SECTION 3: Weaknesses ─────────────────────────────────── */}
          <section className="card weakness-card">
            <div className="card-header">
              <span className="card-icon" style={{ color: "#f43f5e" }}>◈</span>
              <h2 className="card-title" style={{ color: "#f43f5e" }}>Areas to Improve</h2>
            </div>
            <ul className="weakness-list">
              {(report.weaknesses || []).map((w, i) => (
                <li key={i} className="weakness-item">
                  <span className="x-icon">✗</span>
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* ── SECTION 4: Q&A Breakdown ──────────────────────────────── */}
        <section className="card breakdown-card">
          <div className="card-header">
            <span className="card-icon" style={{ color: "#38bdf8" }}>◎</span>
            <h2 className="card-title">Question Breakdown</h2>
          </div>
          <div className="breakdown-table">
            {questions.map((q, i) => {
              const s    = q.score || 0;
              const col  = s >= 7 ? "#34d399" : s >= 5 ? "#fb923c" : "#f43f5e";
              return (
                <div key={i} className="breakdown-row">
                  <div className="bdr-left">
                    <span className="bdr-num">Q{i + 1}</span>
                    <div>
                      <div className="bdr-question">{q.question}</div>
                      {q.answer && (
                        <div className="bdr-answer">"{q.answer.slice(0, 80)}{q.answer.length > 80 ? "…" : ""}"</div>
                      )}
                    </div>
                  </div>
                  <div className="bdr-right">
                    <div className="bdr-score" style={{ color: col }}>{s}/10</div>
                    <div className="bdr-bar-track">
                      <div className="bdr-bar-fill" style={{ width: `${s * 10}%`, background: col }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ── SECTION 5: Recommendations ────────────────────────────── */}
        <section className="card reco-card">
          <div className="card-header">
            <span className="card-icon" style={{ color: "#818cf8" }}>◈</span>
            <h2 className="card-title">Recommended Study Topics</h2>
          </div>
          <div className="reco-grid">
            {(report.recommendations || []).map((r, i) => (
              <div key={i} className="reco-item">
                <span className="reco-idx">{String(i + 1).padStart(2, "0")}</span>
                <span className="reco-text">{r}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── SECTION 6: Score summary banner ──────────────────────── */}
        {report.summary && (
          <section className="summary-banner">
            <div className="summary-quote">"</div>
            <p className="summary-text">{report.summary}</p>
          </section>
        )}

        {/* ── CTA ───────────────────────────────────────────────────── */}
        <div className="cta-row">
          <button className="cta-primary" onClick={() => router.push("/")}>
            Start New Interview →
          </button>
          <button className="cta-secondary" onClick={() => window.print()}>
            Download PDF
          </button>
        </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:ital,wght@0,400;0,500;1,400&family=Playfair+Display:ital,wght@0,700;1,700&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        .report-page {
          min-height: 100vh;
          background: #060d1a;
          background-image: radial-gradient(ellipse 60% 30% at 50% 0%, #0c1f3a 0%, transparent 60%);
          color: #e2e8f0;
          font-family: 'DM Mono', monospace;
        }

        /* Header */
        .report-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 16px 40px;
          border-bottom: 1px solid #1e3a5f;
          position: sticky; top: 0;
          background: rgba(6,13,26,0.95);
          backdrop-filter: blur(10px);
          z-index: 10;
        }
        .logo { font-size: 14px; color: #38bdf8; font-weight: 600; letter-spacing: 0.1em; }
        .header-title { font-size: 13px; color: #475569; letter-spacing: 0.08em; text-transform: uppercase; }
        .action-btn {
          padding: 7px 18px;
          background: linear-gradient(135deg, #0369a1, #0ea5e9);
          border: none; border-radius: 8px;
          color: #fff; font-family: 'DM Mono', monospace;
          font-size: 11px; font-weight: 600;
          letter-spacing: 0.06em; cursor: pointer;
          transition: all 0.2s;
        }
        .action-btn:hover { transform: translateY(-1px); box-shadow: 0 4px 14px rgba(14,165,233,0.3); }

        /* Body */
        .report-body {
          max-width: 860px;
          margin: 0 auto;
          padding: 40px 24px 80px;
          display: flex;
          flex-direction: column;
          gap: 28px;
        }

        /* Hero */
        .hero-section {
          display: flex;
          align-items: center;
          gap: 40px;
          padding: 36px;
          background: linear-gradient(135deg, #0a1628 0%, #0d1f38 100%);
          border: 1px solid #1e3a5f;
          border-radius: 20px;
          position: relative;
          overflow: hidden;
        }
        .hero-section::before {
          content: '';
          position: absolute; top:0; left:0; right:0; height:2px;
          background: linear-gradient(90deg, #0369a1, #38bdf8, #818cf8);
        }
        .score-ring-wrapper {
          position: relative;
          width: 180px; height: 180px;
          flex-shrink: 0;
        }
        .score-center {
          position: absolute; inset: 0;
          display: flex; flex-direction: column;
          align-items: center; justify-content: center;
        }
        .score-num   { font-size: 40px; font-weight: 700; line-height: 1; font-family: 'Playfair Display', serif; }
        .score-denom { font-size: 14px; color: #475569; font-family: 'DM Mono', monospace; }
        .score-label { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; margin-top: 4px; font-family: 'DM Mono', monospace; }
        .hero-meta { flex: 1; }
        .report-title {
          font-family: 'Playfair Display', Georgia, serif;
          font-size: 32px;
          color: #f1f5f9;
          margin-bottom: 20px;
        }
        .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }

        /* Cards */
        .card {
          background: #0a1628;
          border: 1px solid #1e3a5f;
          border-radius: 16px;
          padding: 24px 28px;
        }
        .card-header { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; }
        .card-icon   { font-size: 14px; }
        .card-title  { font-size: 14px; color: #e2e8f0; font-weight: 600; letter-spacing: 0.04em; }
        .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }

        /* Strengths */
        .strength-list, .weakness-list { list-style: none; display: flex; flex-direction: column; gap: 10px; }
        .strength-item, .weakness-item {
          display: flex; align-items: flex-start; gap: 10px;
          font-size: 13px; color: #cbd5e1; line-height: 1.5;
        }
        .check-icon { color: #34d399; flex-shrink: 0; margin-top: 1px; }
        .x-icon     { color: #f43f5e; flex-shrink: 0; margin-top: 1px; }

        /* Breakdown */
        .breakdown-table { display: flex; flex-direction: column; gap: 12px; }
        .breakdown-row {
          display: flex; align-items: flex-start; justify-content: space-between; gap: 16px;
          padding: 14px; background: #0d1a30;
          border: 1px solid #1e3a5f; border-radius: 10px;
        }
        .bdr-left  { display: flex; align-items: flex-start; gap: 12px; flex: 1; min-width: 0; }
        .bdr-num   { font-size: 11px; color: #38bdf8; flex-shrink: 0; padding-top: 2px; letter-spacing: 0.06em; }
        .bdr-question { font-size: 13px; color: #e2e8f0; line-height: 1.4; margin-bottom: 4px; }
        .bdr-answer   { font-size: 11px; color: #475569; font-style: italic; }
        .bdr-right { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
        .bdr-score { font-size: 16px; font-weight: 700; font-family: 'DM Mono', monospace; }
        .bdr-bar-track { width: 80px; height: 4px; background: #1e293b; border-radius: 2px; overflow: hidden; }
        .bdr-bar-fill  { height: 100%; border-radius: 2px; transition: width 0.8s ease; }

        /* Recommendations */
        .reco-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
        .reco-item {
          display: flex; align-items: flex-start; gap: 10px;
          padding: 12px 14px;
          background: rgba(129,140,248,0.06);
          border: 1px solid #818cf830;
          border-radius: 10px;
        }
        .reco-idx { font-size: 10px; color: #818cf8; font-weight: 700; flex-shrink: 0; padding-top: 1px; }
        .reco-text { font-size: 12px; color: #94a3b8; line-height: 1.5; }

        /* Summary */
        .summary-banner {
          padding: 28px 32px;
          background: rgba(56,189,248,0.04);
          border: 1px solid #38bdf820;
          border-radius: 16px;
          position: relative;
        }
        .summary-quote { font-family: 'Playfair Display', serif; font-size: 60px; color: #38bdf820; line-height: 0.5; margin-bottom: 8px; }
        .summary-text  { font-family: 'Georgia', serif; font-size: 15px; color: #94a3b8; line-height: 1.8; font-style: italic; }

        /* CTA */
        .cta-row { display: flex; gap: 16px; justify-content: center; padding-top: 8px; }
        .cta-primary {
          padding: 14px 36px;
          background: linear-gradient(135deg, #0369a1, #0ea5e9);
          border: none; border-radius: 12px;
          color: #fff; font-family: 'DM Mono', monospace;
          font-size: 13px; font-weight: 600; letter-spacing: 0.07em;
          cursor: pointer; transition: all 0.2s;
          box-shadow: 0 4px 16px rgba(14,165,233,0.25);
        }
        .cta-primary:hover { transform: translateY(-2px); box-shadow: 0 8px 24px rgba(14,165,233,0.4); }
        .cta-secondary {
          padding: 14px 28px;
          background: #0a1628; border: 1px solid #334155;
          border-radius: 12px; color: #64748b;
          font-family: 'DM Mono', monospace; font-size: 13px;
          cursor: pointer; transition: all 0.2s;
        }
        .cta-secondary:hover { border-color: #475569; color: #94a3b8; }

        @media (max-width: 600px) {
          .hero-section { flex-direction: column; }
          .two-col { grid-template-columns: 1fr; }
          .meta-grid { grid-template-columns: 1fr; }
        }
        @media print {
          .report-header, .cta-row { display: none; }
          .report-page { background: white; color: black; }
        }
      `}</style>
    </div>
  );
}

// ── Sub-components ──────────────────────────────────────────────────────────
function MetaItem({ label, value }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <span style={{ fontSize: 9, color: "#475569", letterSpacing: "0.1em", textTransform: "uppercase" }}>{label}</span>
      <span style={{ fontSize: 15, color: "#e2e8f0", fontWeight: 600 }}>{value}</span>
    </div>
  );
}
function LoadingScreen() {
  return (
    <div style={{ height: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "#060d1a", color: "#475569", fontFamily: "'DM Mono', monospace", fontSize: 14, gap: 12 }}>
      <div style={{ width:20, height:20, border:"2px solid #1e3a5f", borderTopColor:"#38bdf8", borderRadius:"50%", animation:"spin 1s linear infinite"}}/>
      Generating your report…
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
}
function formatDuration(seconds) {
  if (!seconds) return "25:00";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// ── Demo mock data ───────────────────────────────────────────────────────────
const MOCK_REPORT = {
  overall_score:   7.5,
  strengths: [
    "Strong grasp of machine learning fundamentals",
    "Clear explanation of bias-variance tradeoff",
    "Good practical knowledge of Python and scikit-learn",
    "Confident communication style",
  ],
  weaknesses: [
    "System design answers lacked architectural depth",
    "Limited discussion of production ML challenges",
    "Could improve explanation of distributed systems",
  ],
  recommendations: [
    "Study Grokking the System Design Interview",
    "Practice MLOps: feature stores, model drift, A/B testing",
    "Review distributed computing fundamentals (CAP theorem, consensus)",
    "Implement end-to-end ML project with monitoring",
    "Practice dynamic programming problems on LeetCode",
  ],
  summary: "A strong mid-level candidate with solid ML fundamentals and good communication skills. With focused preparation on system design and production ML challenges, this candidate is well-positioned for senior roles.",
};
const MOCK_INTERVIEW = { duration: 1480, status: "completed" };
const MOCK_QUESTIONS = [
  { question: "Explain the bias-variance tradeoff.", answer: "Bias is error from wrong assumptions, variance is sensitivity to training data.", score: 8 },
  { question: "How would you handle class imbalance?", answer: "I would use SMOTE for oversampling, or adjust class weights in the loss function.", score: 7 },
  { question: "Design a real-time fraud detection system.", answer: "I would use Kafka for event streaming, feature engineering pipeline, and XGBoost.", score: 6 },
  { question: "Explain the attention mechanism in Transformers.", answer: "Attention computes weighted sums of values based on query-key similarity.", score: 8 },
  { question: "How do you handle missing values?", answer: "Impute with mean, median or KNN, or drop columns with high null rates.", score: 9 },
];
