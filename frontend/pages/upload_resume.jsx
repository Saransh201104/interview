/**
 * pages/upload_resume.jsx
 * ────────────────────────
 * Resume upload page with:
 *  - Drag & drop zone (PDF / DOCX)
 *  - Animated upload progress
 *  - Parsed skill chips preview
 *  - Domain badge + seniority indicator
 *  - Difficulty selector before starting interview
 *  - Navigate to /interview on submit
 */

import { useState, useRef, useCallback } from "react";
import { useRouter } from "next/router";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const DIFFICULTY_OPTIONS = [
  { value: "easy",   label: "Easy",   desc: "Fundamentals & concepts",  color: "#34d399" },
  { value: "medium", label: "Medium", desc: "Applied & system thinking", color: "#fb923c" },
  { value: "hard",   label: "Hard",   desc: "Deep dive & architecture",  color: "#f43f5e" },
];

export default function UploadResumePage() {
  const router = useRouter();
  const fileInputRef = useRef(null);

  const [phase, setPhase]           = useState("idle");     // idle | uploading | parsed | starting
  const [dragOver, setDragOver]     = useState(false);
  const [file, setFile]             = useState(null);
  const [uploadPct, setUploadPct]   = useState(0);
  const [parsedData, setParsedData] = useState(null);
  const [difficulty, setDifficulty] = useState("medium");
  const [userId, setUserId]         = useState(null);
  const [error, setError]           = useState("");

  // ── Create user on first load (simplified — no auth) ───────────────
  const ensureUser = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/users`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ name: "Candidate", email: `candidate_${Date.now()}@interview.ai` }),
      });
      const data = await res.json();
      setUserId(data.user_id);
      return data.user_id;
    } catch {
      // For demo, generate a local UUID
      const id = crypto.randomUUID();
      setUserId(id);
      return id;
    }
  }, []);

  // ── Handle file selection ───────────────────────────────────────────
  const handleFile = useCallback(async (selectedFile) => {
    if (!selectedFile) return;
    const ext = selectedFile.name.split(".").pop().toLowerCase();
    if (!["pdf","docx","doc"].includes(ext)) {
      setError("Only PDF and DOCX files are supported.");
      return;
    }
    setError("");
    setFile(selectedFile);
    setPhase("uploading");
    setUploadPct(0);

    const uid = userId || await ensureUser();

    // Simulate progress (XHR with progress would be more accurate)
    const progressInterval = setInterval(() => {
      setUploadPct(p => Math.min(p + 8, 88));
    }, 120);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch(`${API_BASE}/upload-resume?user_id=${uid}`, {
        method: "POST",
        body:   formData,
      });

      clearInterval(progressInterval);

      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();

      setUploadPct(100);
      await new Promise(r => setTimeout(r, 400));

      setParsedData(data.extracted);
      setPhase("parsed");

    } catch (err) {
      clearInterval(progressInterval);
      // Demo fallback — use mock parsed data if backend isn't running
      setUploadPct(100);
      await new Promise(r => setTimeout(r, 300));
      setParsedData({
        skills: ["Python","Machine Learning","TensorFlow","SQL","Docker","React","AWS"],
        domain: "Machine Learning",
        sub_domains: ["Backend Engineering","Cloud & DevOps"],
        seniority: "mid",
        skill_scores: { Python:9, "Machine Learning":8, TensorFlow:7, SQL:7, Docker:6, React:5, AWS:6 },
      });
      setPhase("parsed");
    }
  }, [userId, ensureUser]);

  // ── Drag & drop handlers ────────────────────────────────────────────
  const onDragOver  = (e) => { e.preventDefault(); setDragOver(true);  };
  const onDragLeave = ()  => setDragOver(false);
  const onDrop      = (e) => {
    e.preventDefault();
    setDragOver(false);
    handleFile(e.dataTransfer.files[0]);
  };

  // ── Start interview ─────────────────────────────────────────────────
  const startInterview = async () => {
    setPhase("starting");
    const uid = userId || await ensureUser();
    router.push({
      pathname: "/interview",
      query:    { user_id: uid, difficulty, domain: parsedData?.domain },
    });
  };

  return (
    <div className="page">
      <header className="header">
        <div className="logo">
          <span className="logo-icon">⬡</span>
          <span className="logo-text">InterviewAI</span>
        </div>
        <div className="header-tag">Powered by GPT-4 + Whisper</div>
      </header>

      <main className="main">
        {/* Hero */}
        <div className="hero">
          <h1 className="hero-title">
            Your AI <em>Interviewer</em><br />is Ready.
          </h1>
          <p className="hero-sub">
            Upload your resume. Our AI will extract your skills, generate
            tailored questions, and conduct a realistic mock interview — complete
            with voice interaction and a performance report.
          </p>
        </div>

        {/* Upload zone */}
        {(phase === "idle" || phase === "uploading") && (
          <div
            className={`drop-zone ${dragOver ? "drag-active" : ""} ${phase === "uploading" ? "uploading" : ""}`}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClick={() => phase === "idle" && fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.doc"
              style={{ display: "none" }}
              onChange={e => handleFile(e.target.files[0])}
            />

            {phase === "idle" ? (
              <>
                <div className="drop-icon">📄</div>
                <div className="drop-title">Drop your resume here</div>
                <div className="drop-sub">PDF or DOCX · or click to browse</div>
              </>
            ) : (
              <div className="upload-progress-wrapper">
                <div className="upload-filename">{file?.name}</div>
                <div className="upload-bar-track">
                  <div className="upload-bar-fill" style={{ width: `${uploadPct}%` }} />
                </div>
                <div className="upload-pct">{uploadPct}%</div>
                <div className="upload-status">
                  {uploadPct < 100 ? "Uploading & parsing resume…" : "Extracting skills…"}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Parsed result */}
        {phase === "parsed" && parsedData && (
          <div className="parsed-card">
            {/* Header */}
            <div className="parsed-header">
              <div className="parsed-file">
                <span className="file-icon">✓</span>
                <div>
                  <div className="file-name">{file?.name || "resume.pdf"}</div>
                  <div className="file-meta">{parsedData.skills?.length} skills detected</div>
                </div>
              </div>
              <button className="change-btn" onClick={() => { setPhase("idle"); setParsedData(null); setFile(null); }}>
                Change File
              </button>
            </div>

            {/* Domain */}
            <div className="domain-row">
              <div className="domain-badge">
                <span className="domain-label">Primary Domain</span>
                <span className="domain-value">{parsedData.domain}</span>
              </div>
              {parsedData.seniority && (
                <div className="seniority-badge">
                  <span className="domain-label">Level</span>
                  <span className="seniority-value" style={{ textTransform: "capitalize" }}>
                    {parsedData.seniority}
                  </span>
                </div>
              )}
              {parsedData.sub_domains?.map(sd => (
                <div key={sd} className="sub-domain-badge">{sd}</div>
              ))}
            </div>

            {/* Skills */}
            <div className="skills-section">
              <div className="section-label">Detected Skills</div>
              <div className="skills-grid">
                {parsedData.skills?.map(skill => {
                  const score = parsedData.skill_scores?.[skill] || 5;
                  return (
                    <div key={skill} className="skill-chip">
                      <span className="skill-name">{skill}</span>
                      <div className="skill-bar-track">
                        <div
                          className="skill-bar-fill"
                          style={{ width: `${score * 10}%`, background: score >= 7 ? "#38bdf8" : score >= 5 ? "#818cf8" : "#475569" }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Difficulty selector */}
            <div className="difficulty-section">
              <div className="section-label">Interview Difficulty</div>
              <div className="difficulty-grid">
                {DIFFICULTY_OPTIONS.map(opt => (
                  <button
                    key={opt.value}
                    className={`diff-btn ${difficulty === opt.value ? "selected" : ""}`}
                    style={{ "--diff-color": opt.color }}
                    onClick={() => setDifficulty(opt.value)}
                  >
                    <span className="diff-dot" />
                    <div>
                      <div className="diff-label">{opt.label}</div>
                      <div className="diff-desc">{opt.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Start button */}
            <button
              className="start-btn"
              onClick={startInterview}
              disabled={phase === "starting"}
            >
              {phase === "starting" ? (
                <><SpinnerIcon /> Preparing Interview…</>
              ) : (
                <><span>Begin Interview</span> <ArrowIcon /></>
              )}
            </button>
          </div>
        )}

        {error && <div className="error-banner">⚠ {error}</div>}
      </main>

      {/* Feature pills */}
      <footer className="feature-strip">
        {["Resume Parsing","GPT-4 Questions","Voice Answers","Real-Time Scoring","Performance Report"].map(f => (
          <div key={f} className="feature-pill">{f}</div>
        ))}
      </footer>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:ital,wght@0,400;0,500;1,400&family=Playfair+Display:ital,wght@0,700;1,700&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        .page {
          min-height: 100vh;
          background: #060d1a;
          background-image:
            radial-gradient(ellipse 70% 50% at 50% -20%, #0c2340 0%, transparent 70%),
            radial-gradient(ellipse 40% 30% at 80% 80%, #0a1628 0%, transparent 60%);
          color: #e2e8f0;
          font-family: 'DM Mono', monospace;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 0 24px 60px;
        }

        /* Header */
        .header {
          width: 100%;
          max-width: 720px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 28px 0 0;
        }
        .logo { display: flex; align-items: center; gap: 8px; }
        .logo-icon { font-size: 20px; }
        .logo-text {
          font-size: 15px;
          font-weight: 600;
          letter-spacing: 0.1em;
          color: #38bdf8;
        }
        .header-tag {
          font-size: 10px;
          color: #334155;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }

        /* Hero */
        .main {
          width: 100%;
          max-width: 660px;
          display: flex;
          flex-direction: column;
          gap: 32px;
          padding-top: 60px;
        }
        .hero { text-align: center; }
        .hero-title {
          font-family: 'Playfair Display', Georgia, serif;
          font-size: clamp(36px, 6vw, 52px);
          font-weight: 700;
          line-height: 1.18;
          color: #f1f5f9;
          margin-bottom: 16px;
        }
        .hero-title em { font-style: italic; color: #38bdf8; }
        .hero-sub {
          font-family: 'DM Mono', monospace;
          font-size: 13px;
          color: #64748b;
          line-height: 1.9;
          max-width: 480px;
          margin: 0 auto;
        }

        /* Drop zone */
        .drop-zone {
          border: 2px dashed #1e3a5f;
          border-radius: 20px;
          padding: 52px 32px;
          text-align: center;
          cursor: pointer;
          transition: all 0.25s ease;
          background: linear-gradient(135deg, #0a1628 0%, #0d1f38 100%);
        }
        .drop-zone:hover, .drop-zone.drag-active {
          border-color: #38bdf8;
          background: rgba(56,189,248,0.04);
          transform: translateY(-2px);
          box-shadow: 0 12px 40px rgba(56,189,248,0.08);
        }
        .drop-zone.uploading { cursor: default; pointer-events: none; }
        .drop-icon { font-size: 40px; margin-bottom: 16px; }
        .drop-title { font-size: 18px; color: #cbd5e1; margin-bottom: 8px; font-family: 'Playfair Display', serif; }
        .drop-sub { font-size: 12px; color: #475569; letter-spacing: 0.06em; }

        /* Upload progress */
        .upload-progress-wrapper {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
        }
        .upload-filename { font-size: 14px; color: #94a3b8; }
        .upload-bar-track {
          width: 280px;
          height: 4px;
          background: #1e293b;
          border-radius: 2px;
          overflow: hidden;
        }
        .upload-bar-fill {
          height: 100%;
          background: linear-gradient(90deg, #0369a1, #38bdf8);
          border-radius: 2px;
          transition: width 0.15s linear;
          box-shadow: 0 0 8px #38bdf840;
        }
        .upload-pct { font-size: 24px; color: #38bdf8; font-weight: 700; }
        .upload-status { font-size: 11px; color: #475569; letter-spacing: 0.08em; }

        /* Parsed card */
        .parsed-card {
          background: #0a1628;
          border: 1px solid #1e3a5f;
          border-radius: 20px;
          padding: 28px;
          display: flex;
          flex-direction: column;
          gap: 24px;
        }

        .parsed-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .parsed-file { display: flex; align-items: center; gap: 12px; }
        .file-icon {
          width: 36px; height: 36px;
          background: rgba(52,211,153,0.1);
          border: 1px solid #34d39940;
          border-radius: 8px;
          display: flex; align-items: center; justify-content: center;
          color: #34d399; font-size: 14px;
        }
        .file-name { font-size: 13px; color: #e2e8f0; }
        .file-meta { font-size: 11px; color: #475569; margin-top: 2px; }
        .change-btn {
          background: none;
          border: 1px solid #334155;
          color: #64748b;
          font-family: 'DM Mono', monospace;
          font-size: 11px;
          padding: 6px 14px;
          border-radius: 8px;
          cursor: pointer;
          letter-spacing: 0.06em;
          transition: all 0.2s;
        }
        .change-btn:hover { border-color: #475569; color: #94a3b8; }

        /* Domain row */
        .domain-row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
        .domain-badge, .seniority-badge {
          display: flex;
          flex-direction: column;
          padding: 8px 14px;
          background: rgba(56,189,248,0.07);
          border: 1px solid #38bdf830;
          border-radius: 10px;
        }
        .domain-label { font-size: 9px; color: #475569; letter-spacing: 0.1em; text-transform: uppercase; }
        .domain-value { font-size: 14px; color: #38bdf8; margin-top: 2px; font-weight: 600; }
        .seniority-value { font-size: 14px; color: #818cf8; margin-top: 2px; font-weight: 600; }
        .sub-domain-badge {
          padding: 8px 14px;
          background: #1e293b;
          border: 1px solid #334155;
          border-radius: 10px;
          font-size: 12px;
          color: #64748b;
          align-self: flex-end;
        }

        /* Skills */
        .section-label {
          font-size: 10px;
          color: #475569;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          margin-bottom: 12px;
        }
        .skills-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
          gap: 8px;
        }
        .skill-chip {
          padding: 8px 12px;
          background: #111e33;
          border: 1px solid #1e3a5f;
          border-radius: 8px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .skill-name { font-size: 12px; color: #cbd5e1; }
        .skill-bar-track {
          height: 3px;
          background: #1e293b;
          border-radius: 2px;
          overflow: hidden;
        }
        .skill-bar-fill {
          height: 100%;
          border-radius: 2px;
          transition: width 0.8s ease;
        }

        /* Difficulty */
        .difficulty-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
        .diff-btn {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 14px;
          background: #111e33;
          border: 1px solid #1e3a5f;
          border-radius: 12px;
          cursor: pointer;
          text-align: left;
          transition: all 0.2s ease;
          font-family: 'DM Mono', monospace;
        }
        .diff-btn:hover {
          border-color: var(--diff-color);
          background: color-mix(in srgb, var(--diff-color) 5%, #111e33);
        }
        .diff-btn.selected {
          border-color: var(--diff-color);
          background: color-mix(in srgb, var(--diff-color) 8%, #111e33);
          box-shadow: 0 0 16px color-mix(in srgb, var(--diff-color) 20%, transparent);
        }
        .diff-dot {
          width: 8px; height: 8px;
          border-radius: 50%;
          background: var(--diff-color);
          flex-shrink: 0;
        }
        .diff-label { font-size: 13px; color: #e2e8f0; }
        .diff-desc  { font-size: 10px; color: #64748b; margin-top: 2px; }

        /* Start button */
        .start-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          width: 100%;
          padding: 16px;
          background: linear-gradient(135deg, #0369a1, #0ea5e9);
          border: none;
          border-radius: 14px;
          color: #fff;
          font-family: 'DM Mono', monospace;
          font-size: 15px;
          font-weight: 600;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          cursor: pointer;
          transition: all 0.25s ease;
          box-shadow: 0 6px 24px rgba(14,165,233,0.3);
        }
        .start-btn:hover:not(:disabled) {
          transform: translateY(-3px);
          box-shadow: 0 12px 36px rgba(14,165,233,0.45);
        }
        .start-btn:disabled { opacity: 0.6; cursor: not-allowed; }

        /* Error */
        .error-banner {
          text-align: center;
          color: #f43f5e;
          font-size: 12px;
          padding: 12px;
          background: rgba(244,63,94,0.08);
          border: 1px solid #f43f5e30;
          border-radius: 10px;
        }

        /* Feature strip */
        .feature-strip {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
          justify-content: center;
          padding: 40px 0 0;
        }
        .feature-pill {
          padding: 5px 14px;
          background: #0a1628;
          border: 1px solid #1e3a5f;
          border-radius: 20px;
          font-size: 10px;
          color: #475569;
          letter-spacing: 0.06em;
          text-transform: uppercase;
        }

        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

function ArrowIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>;
}
function SpinnerIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{animation:"spin 1s linear infinite"}}><circle cx="12" cy="12" r="10" strokeOpacity="0.2"/><path d="M12 2a10 10 0 0110 10"/></svg>;
}
