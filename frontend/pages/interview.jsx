/**
 * pages/interview.jsx
 * ────────────────────
 * Main interview room:
 *  - Avatar (Three.js) + TTS audio playback
 *  - Question display with typewriter reveal
 *  - Voice recorder → transcript → submit
 *  - Real-time answer evaluation
 *  - Follow-up question injection
 *  - Adaptive difficulty
 *  - Interview timer (25 min)
 *  - End interview → navigate to /report
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/router";
import Avatar          from "../components/Avatar";
import VoiceRecorder   from "../components/VoiceRecorder";
import QuestionDisplay from "../components/QuestionDisplay";
import Timer           from "../components/Timer";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

// ── Interview phases ─────────────────────────────────────────────────────
const PHASE = {
  LOADING:    "loading",
  SPEAKING:   "speaking",   // avatar reading question
  ANSWERING:  "answering",  // user recording
  EVALUATING: "evaluating", // backend scoring
  FOLLOWUP:   "followup",   // follow-up question shown
  FINISHED:   "finished",
};

export default function InterviewPage() {
  const router = useRouter();
  const { user_id, difficulty: initDiff = "medium", domain } = router.query;

  // ── Core state ─────────────────────────────────────────────────────
  const [phase,        setPhase]        = useState(PHASE.LOADING);
  const [interviewId,  setInterviewId]  = useState(null);
  const [questions,    setQuestions]    = useState([]);
  const [qIndex,       setQIndex]       = useState(0);
  const [currentQ,     setCurrentQ]     = useState(null);
  const [evaluation,   setEvaluation]   = useState(null);
  const [followUp,     setFollowUp]     = useState(null);
  const [transcript,   setTranscript]   = useState("");
  const [audioLevel,   setAudioLevel]   = useState(0);
  const [difficulty,   setDifficulty]   = useState(initDiff);
  const [isSpeaking,   setIsSpeaking]   = useState(false);
  const [recentScores, setRecentScores] = useState([]);
  const [interviewStart] = useState(Date.now());

  const audioRef        = useRef(null);
  const speakQueueRef   = useRef([]);
  const answerHistoryRef = useRef([]); // [{question_id, score}]

  // ── Initialize interview ─────────────────────────────────────────────
  useEffect(() => {
    if (!router.isReady) return;
    initInterview();
  }, [router.isReady]);

  const initInterview = async () => {
    try {
      const res = await fetch(`${API_BASE}/interviews/start`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          user_id:    user_id || "demo-user",
          difficulty: initDiff,
        }),
      });
      const data = await res.json();
      setInterviewId(data.interview_id);
      setQuestions(data.questions || []);
      loadQuestion(data.questions[0], 0);
    } catch (err) {
      // Demo fallback: mock questions
      const mockQs = getMockQuestions(initDiff);
      setInterviewId("demo-interview-" + Date.now());
      setQuestions(mockQs);
      loadQuestion(mockQs[0], 0);
    }
  };

  // ── Load a question ──────────────────────────────────────────────────
  const loadQuestion = async (q, idx) => {
    setCurrentQ(q);
    setQIndex(idx);
    setEvaluation(null);
    setFollowUp(null);
    setTranscript("");
    setPhase(PHASE.SPEAKING);
    await speakText(q.question_text || q.text);
    setPhase(PHASE.ANSWERING);
  };

  // ── Text-to-speech ────────────────────────────────────────────────────
  const speakText = useCallback(async (text) => {
    setIsSpeaking(true);

    // Try backend TTS first
    try {
      const res = await fetch(`${API_BASE}/speech/synthesize`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ text, voice_id: "interviewer" }),
      });
      if (res.ok) {
        const { audio } = await res.json();
        const bytes    = Uint8Array.from(atob(audio), c => c.charCodeAt(0));
        const blob     = new Blob([bytes], { type: "audio/mp3" });
        const url      = URL.createObjectURL(blob);
        await playAudio(url);
        URL.revokeObjectURL(url);
        setIsSpeaking(false);
        return;
      }
    } catch (_) {}

    // Fallback: Web Speech API
    await speakBrowserTTS(text);
    setIsSpeaking(false);
  }, []);

  const playAudio = (url) => new Promise((resolve) => {
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.src = url;
    audioRef.current.onended = resolve;
    audioRef.current.onerror = resolve;
    audioRef.current.play().catch(resolve);
  });

  const speakBrowserTTS = (text) => new Promise((resolve) => {
    if (!window.speechSynthesis) { resolve(); return; }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.rate   = 0.95;
    utt.pitch  = 1.0;
    utt.volume = 1.0;
    utt.onend  = resolve;
    utt.onerror = resolve;
    // Prefer a good English voice
    const voices = window.speechSynthesis.getVoices();
    const pref   = voices.find(v => v.lang === "en-US" && v.name.includes("Google"))
                || voices.find(v => v.lang.startsWith("en"))
                || voices[0];
    if (pref) utt.voice = pref;
    window.speechSynthesis.speak(utt);
  });

  // ── Submit answer ─────────────────────────────────────────────────────
  const handleTranscript = useCallback(async (text) => {
    if (!text || !currentQ) return;
    setTranscript(text);
    setPhase(PHASE.EVALUATING);

    const questionId   = currentQ.question_id || currentQ.id;
    const questionText = currentQ.question_text || currentQ.text;

    try {
      const res = await fetch(`${API_BASE}/submit-answer`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          interview_id: interviewId,
          question_id:  questionId,
          question_text: questionText,
          answer_text:  text,
        }),
      });
      const data = await res.json();
      setEvaluation(data.evaluation);
      setFollowUp(data.followup_question ? { text: data.followup_question.text, type: data.followup_question.type } : null);

      // Track scores for adaptive difficulty
      const score = data.evaluation?.score || 5;
      const newScores = [...recentScores, score].slice(-3);
      setRecentScores(newScores);
      answerHistoryRef.current.push({ question_id: questionId, score });

      setPhase(PHASE.FOLLOWUP);

    } catch (_) {
      // Demo fallback evaluation
      const mockEval = {
        score:      7,
        accuracy:   "partial",
        feedback:   "Good attempt! Consider adding more technical depth and specific examples.",
        confidence: "medium",
      };
      setEvaluation(mockEval);
      setFollowUp({ text: "Can you give a concrete real-world example of that?", type: "example" });
      setPhase(PHASE.FOLLOWUP);
    }
  }, [currentQ, interviewId, recentScores]);

  // ── Advance to next question ──────────────────────────────────────────
  const nextQuestion = async () => {
    const nextIdx = qIndex + 1;

    if (nextIdx >= questions.length) {
      // Check if we need to fetch more questions
      if (answerHistoryRef.current.length < 12) {
        await fetchMoreQuestions();
        return;
      }
      endInterview();
      return;
    }

    loadQuestion(questions[nextIdx], nextIdx);
  };

  const fetchMoreQuestions = async () => {
    try {
      const res = await fetch(
        `${API_BASE}/generate-questions?skills=${domain || "Python,ML"}&difficulty=${difficulty}&count=5`
      );
      const data = await res.json();
      const newQs = (data.questions || []).map((text, i) => ({
        id: `extra-${i}`,
        question_id: `extra-${i}`,
        text,
        question_text: text,
        category: "conceptual",
        difficulty,
        skill_tags: [],
        hint: "",
        expected_keywords: [],
      }));
      const updated = [...questions, ...newQs];
      setQuestions(updated);
      loadQuestion(updated[qIndex + 1], qIndex + 1);
    } catch (_) {
      endInterview();
    }
  };

  // ── End interview ─────────────────────────────────────────────────────
  const endInterview = async () => {
    setPhase(PHASE.FINISHED);
    const durationSeconds = Math.round((Date.now() - interviewStart) / 1000);

    try {
      await fetch(`${API_BASE}/interviews/${interviewId}/end?duration_seconds=${durationSeconds}`, {
        method: "POST",
      });
    } catch (_) {}

    router.push({ pathname: "/report", query: { interview_id: interviewId } });
  };

  // ── Keyboard shortcut: Space to stop recording ────────────────────────
  useEffect(() => {
    const handler = (e) => {
      if (e.code === "Space" && e.target === document.body) e.preventDefault();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  // ── Derived ───────────────────────────────────────────────────────────
  const isListening = phase === PHASE.ANSWERING;
  const qText       = currentQ?.question_text || currentQ?.text || "";
  const displayQ    = currentQ ? {
    ...currentQ,
    text: qText,
  } : null;

  return (
    <div className="interview-page">
      <audio ref={audioRef} style={{ display: "none" }} />

      {/* ── Top bar ────────────────────────────────────────────────── */}
      <header className="top-bar">
        <div className="session-info">
          <span className="session-dot" />
          <span className="session-label">Live Interview</span>
        </div>
        <div className="center-info">
          {domain && <span className="domain-chip">{domain}</span>}
          <span className="diff-chip" data-diff={difficulty}>{difficulty}</span>
        </div>
        <button className="end-btn" onClick={endInterview}>End Interview</button>
      </header>

      {/* ── Main layout ───────────────────────────────────────────── */}
      <div className="interview-layout">

        {/* LEFT: Avatar + Timer */}
        <aside className="left-panel">
          <div className="avatar-container">
            <Avatar
              isSpeaking={isSpeaking}
              isListening={isListening}
              audioLevel={audioLevel}
            />
          </div>
          <div className="timer-panel">
            <Timer
              durationMinutes={25}
              onTimeUp={endInterview}
              isPaused={phase === PHASE.LOADING || phase === PHASE.FINISHED}
            />
          </div>
          <div className="progress-summary">
            <div className="prog-item">
              <span className="prog-num">{qIndex + 1}</span>
              <span className="prog-label">Question</span>
            </div>
            <div className="prog-divider" />
            <div className="prog-item">
              <span className="prog-num">{answerHistoryRef.current.length}</span>
              <span className="prog-label">Answered</span>
            </div>
            <div className="prog-divider" />
            <div className="prog-item">
              <span className="prog-num" style={{ color: avgScoreColor(recentScores) }}>
                {recentScores.length > 0 ? (recentScores.reduce((a,b)=>a+b,0)/recentScores.length).toFixed(1) : "–"}
              </span>
              <span className="prog-label">Avg Score</span>
            </div>
          </div>
        </aside>

        {/* RIGHT: Question + Recorder */}
        <main className="right-panel">

          {/* Phase status strip */}
          <div className="phase-strip">
            <PhaseStep label="Question" active={phase === PHASE.SPEAKING || phase === PHASE.ANSWERING} done={phase === PHASE.EVALUATING || phase === PHASE.FOLLOWUP} />
            <div className="phase-line" />
            <PhaseStep label="Answer"   active={phase === PHASE.ANSWERING}   done={phase === PHASE.EVALUATING || phase === PHASE.FOLLOWUP} />
            <div className="phase-line" />
            <PhaseStep label="Evaluate" active={phase === PHASE.EVALUATING}  done={phase === PHASE.FOLLOWUP} />
          </div>

          {/* Question display */}
          <div className="question-area">
            {phase === PHASE.LOADING ? (
              <div className="loading-screen">
                <div className="loading-spinner" />
                <span>Preparing your interview…</span>
              </div>
            ) : (
              <QuestionDisplay
                question={displayQ}
                questionNumber={qIndex + 1}
                totalQuestions={Math.max(questions.length, 10)}
                evaluation={evaluation}
                followUp={followUp}
                isLoading={phase === PHASE.LOADING}
              />
            )}
          </div>

          {/* Voice recorder */}
          {(phase === PHASE.ANSWERING || phase === PHASE.EVALUATING) && (
            <div className="recorder-area">
              <VoiceRecorder
                onTranscript={handleTranscript}
                onAudioLevel={setAudioLevel}
                disabled={phase !== PHASE.ANSWERING}
              />
            </div>
          )}

          {/* Evaluation done → Next button */}
          {phase === PHASE.FOLLOWUP && (
            <div className="next-area">
              <div className="answer-preview">
                <span className="answer-label">Your Answer:</span>
                <p className="answer-text">"{transcript}"</p>
              </div>
              <button className="next-btn" onClick={nextQuestion}>
                {qIndex + 1 >= questions.length ? "Generate More Questions →" : "Next Question →"}
              </button>
            </div>
          )}

          {/* Speaking overlay */}
          {phase === PHASE.SPEAKING && (
            <div className="speaking-overlay">
              <div className="speaking-wave">
                {[...Array(5)].map((_,i) => (
                  <div key={i} className="sw-bar" style={{ animationDelay: `${i*0.12}s` }} />
                ))}
              </div>
              <span>AI is reading the question…</span>
            </div>
          )}

          {/* Evaluating overlay */}
          {phase === PHASE.EVALUATING && (
            <div className="evaluating-indicator">
              <div className="eval-spinner" />
              <span>Analyzing your answer…</span>
            </div>
          )}
        </main>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:ital,wght@0,400;0,500;1,400&family=Playfair+Display:ital,wght@0,700;1,700&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        .interview-page {
          min-height: 100vh;
          background: #060d1a;
          background-image: radial-gradient(ellipse 60% 40% at 30% 0%, #0c1f3a 0%, transparent 65%);
          color: #e2e8f0;
          font-family: 'DM Mono', monospace;
          display: flex;
          flex-direction: column;
        }

        /* Top bar */
        .top-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 14px 28px;
          border-bottom: 1px solid #1e3a5f;
          background: rgba(6,13,26,0.9);
          backdrop-filter: blur(8px);
          position: sticky;
          top: 0;
          z-index: 100;
        }
        .session-info { display: flex; align-items: center; gap: 8px; }
        .session-dot  {
          width: 8px; height: 8px; border-radius: 50%;
          background: #34d399;
          animation: livePulse 1.5s ease-in-out infinite;
        }
        @keyframes livePulse { 0%,100%{opacity:1;box-shadow:0 0 0 0 #34d39940} 50%{opacity:0.7;box-shadow:0 0 0 5px transparent} }
        .session-label { font-size: 12px; color: #34d399; letter-spacing: 0.1em; text-transform: uppercase; }
        .center-info { display: flex; gap: 8px; align-items: center; }
        .domain-chip {
          padding: 3px 12px;
          background: rgba(56,189,248,0.08);
          border: 1px solid #38bdf830;
          border-radius: 20px;
          font-size: 11px;
          color: #38bdf8;
        }
        .diff-chip {
          padding: 3px 12px;
          border-radius: 20px;
          font-size: 11px;
          text-transform: capitalize;
          border: 1px solid;
        }
        .diff-chip[data-diff="easy"]   { color: #34d399; border-color: #34d39940; background: rgba(52,211,153,0.08); }
        .diff-chip[data-diff="medium"] { color: #fb923c; border-color: #fb923c40; background: rgba(251,146,60,0.08); }
        .diff-chip[data-diff="hard"]   { color: #f43f5e; border-color: #f43f5e40; background: rgba(244,63,94,0.08); }
        .end-btn {
          padding: 7px 18px;
          background: transparent;
          border: 1px solid #334155;
          border-radius: 8px;
          color: #64748b;
          font-family: 'DM Mono', monospace;
          font-size: 11px;
          letter-spacing: 0.06em;
          cursor: pointer;
          transition: all 0.2s;
        }
        .end-btn:hover { border-color: #f43f5e; color: #f43f5e; }

        /* Layout */
        .interview-layout {
          flex: 1;
          display: grid;
          grid-template-columns: 280px 1fr;
          gap: 0;
          height: calc(100vh - 53px);
        }

        /* Left panel */
        .left-panel {
          border-right: 1px solid #1e3a5f;
          padding: 28px 20px;
          display: flex;
          flex-direction: column;
          gap: 24px;
          align-items: center;
          background: rgba(10,22,40,0.6);
        }
        .avatar-container {
          width: 220px;
          height: 220px;
          border-radius: 50%;
          overflow: hidden;
          border: 2px solid #1e3a5f;
          background: #080f1f;
        }
        .timer-panel { width: 100%; display: flex; justify-content: center; }
        .progress-summary {
          width: 100%;
          display: flex;
          justify-content: space-around;
          padding: 14px;
          background: #0a1628;
          border: 1px solid #1e3a5f;
          border-radius: 12px;
        }
        .prog-item { display: flex; flex-direction: column; align-items: center; gap: 3px; }
        .prog-num  { font-size: 20px; font-weight: 700; color: #38bdf8; }
        .prog-label { font-size: 9px; color: #475569; letter-spacing: 0.08em; text-transform: uppercase; }
        .prog-divider { width: 1px; background: #1e3a5f; align-self: stretch; }

        /* Right panel */
        .right-panel {
          padding: 28px 36px;
          display: flex;
          flex-direction: column;
          gap: 24px;
          overflow-y: auto;
        }

        /* Phase steps */
        .phase-strip {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .phase-line { flex: 1; height: 1px; background: #1e3a5f; }

        /* Question area */
        .question-area { flex: 0 0 auto; }

        /* Loading */
        .loading-screen {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          height: 160px;
          color: #475569;
          font-size: 13px;
        }
        .loading-spinner {
          width: 20px; height: 20px;
          border: 2px solid #1e3a5f;
          border-top-color: #38bdf8;
          border-radius: 50%;
          animation: spin 1s linear infinite;
        }

        /* Recorder area */
        .recorder-area {
          background: #0a1628;
          border: 1px solid #1e3a5f;
          border-radius: 16px;
          overflow: hidden;
        }

        /* Speaking overlay */
        .speaking-overlay {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 16px;
          padding: 20px;
          background: rgba(56,189,248,0.04);
          border: 1px solid #38bdf820;
          border-radius: 12px;
          color: #475569;
          font-size: 12px;
        }
        .speaking-wave { display: flex; align-items: center; gap: 3px; height: 24px; }
        .sw-bar {
          width: 3px;
          background: #38bdf8;
          border-radius: 2px;
          animation: swPulse 0.8s ease-in-out infinite alternate;
        }
        .sw-bar:nth-child(1) { height: 8px; }
        .sw-bar:nth-child(2) { height: 14px; }
        .sw-bar:nth-child(3) { height: 20px; }
        .sw-bar:nth-child(4) { height: 14px; }
        .sw-bar:nth-child(5) { height: 8px; }
        @keyframes swPulse { from{transform:scaleY(0.4)} to{transform:scaleY(1)} }

        /* Evaluating */
        .evaluating-indicator {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 16px;
          color: #475569;
          font-size: 12px;
        }
        .eval-spinner {
          width: 16px; height: 16px;
          border: 2px solid #1e3a5f;
          border-top-color: #818cf8;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        /* Next area */
        .next-area {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .answer-preview {
          padding: 14px 18px;
          background: #0a1628;
          border: 1px solid #1e3a5f;
          border-radius: 12px;
        }
        .answer-label {
          font-size: 10px;
          color: #475569;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          display: block;
          margin-bottom: 6px;
        }
        .answer-text {
          font-family: 'Georgia', serif;
          font-size: 13px;
          color: #94a3b8;
          line-height: 1.6;
          font-style: italic;
        }
        .next-btn {
          padding: 14px 28px;
          background: linear-gradient(135deg, #0369a1, #0ea5e9);
          border: none;
          border-radius: 12px;
          color: #fff;
          font-family: 'DM Mono', monospace;
          font-size: 13px;
          font-weight: 600;
          letter-spacing: 0.07em;
          cursor: pointer;
          transition: all 0.2s ease;
          align-self: flex-end;
          box-shadow: 0 4px 16px rgba(14,165,233,0.25);
        }
        .next-btn:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 24px rgba(14,165,233,0.4);
        }

        @keyframes spin { to { transform: rotate(360deg); } }

        /* Responsive */
        @media (max-width: 768px) {
          .interview-layout { grid-template-columns: 1fr; }
          .left-panel {
            flex-direction: row;
            border-right: none;
            border-bottom: 1px solid #1e3a5f;
            padding: 16px;
            height: auto;
          }
          .avatar-container { width: 80px; height: 80px; }
          .right-panel { padding: 16px 20px; }
        }
      `}</style>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function avgScoreColor(scores) {
  if (!scores.length) return "#475569";
  const avg = scores.reduce((a,b)=>a+b,0)/scores.length;
  return avg >= 7 ? "#34d399" : avg >= 5 ? "#fb923c" : "#f43f5e";
}

function PhaseStep({ label, active, done }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <div style={{
        width: 20, height: 20, borderRadius: "50%",
        background: done   ? "#34d399"
                  : active ? "#38bdf8"
                  : "#1e293b",
        border: `2px solid ${done ? "#34d399" : active ? "#38bdf8" : "#334155"}`,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 10, color: "#fff", flexShrink: 0,
        transition: "all 0.3s ease",
      }}>
        {done ? "✓" : ""}
      </div>
      <span style={{
        fontSize: 10,
        color: done ? "#34d399" : active ? "#38bdf8" : "#334155",
        letterSpacing: "0.07em", textTransform: "uppercase",
        transition: "color 0.3s ease",
      }}>
        {label}
      </span>
    </div>
  );
}

function getMockQuestions(difficulty) {
  const bank = {
    easy: [
      { id:"q1", question_id:"q1", text:"Tell me about yourself and your technical background.", question_text:"Tell me about yourself and your technical background.", category:"behavioral", difficulty:"easy", skill_tags:[], hint:"", expected_keywords:["experience","skills","background"] },
      { id:"q2", question_id:"q2", text:"What is the difference between supervised and unsupervised learning?", question_text:"What is the difference between supervised and unsupervised learning?", category:"conceptual", difficulty:"easy", skill_tags:["Machine Learning"], hint:"Think about whether labels are present.", expected_keywords:["labels","clustering","classification"] },
    ],
    medium: [
      { id:"q1", question_id:"q1", text:"Explain the bias-variance tradeoff with a concrete example.", question_text:"Explain the bias-variance tradeoff with a concrete example.", category:"conceptual", difficulty:"medium", skill_tags:["Machine Learning"], hint:"Think about model complexity.", expected_keywords:["bias","variance","overfitting","underfitting"] },
      { id:"q2", question_id:"q2", text:"How does gradient descent work and how does the learning rate affect convergence?", question_text:"How does gradient descent work and how does the learning rate affect convergence?", category:"conceptual", difficulty:"medium", skill_tags:["Machine Learning"], hint:"Consider very large vs very small learning rates.", expected_keywords:["loss function","learning rate","convergence","local minimum"] },
      { id:"q3", question_id:"q3", text:"You have a dataset with 95% class A and 5% class B. How do you handle this imbalance?", question_text:"You have a dataset with 95% class A and 5% class B. How do you handle this imbalance?", category:"practical", difficulty:"medium", skill_tags:["Machine Learning"], hint:"Consider SMOTE, cost-sensitive learning, evaluation metrics.", expected_keywords:["smote","oversampling","f1","precision","recall"] },
    ],
    hard: [
      { id:"q1", question_id:"q1", text:"Design an ML pipeline for real-time fraud detection processing 1M transactions per day.", question_text:"Design an ML pipeline for real-time fraud detection processing 1M transactions per day.", category:"system_design", difficulty:"hard", skill_tags:["Machine Learning","AWS"], hint:"Consider feature store, latency, retraining.", expected_keywords:["feature store","model serving","latency","retraining","monitoring"] },
      { id:"q2", question_id:"q2", text:"Explain the attention mechanism in Transformers. Why did it replace RNNs for NLP?", question_text:"Explain the attention mechanism in Transformers. Why did it replace RNNs for NLP?", category:"conceptual", difficulty:"hard", skill_tags:["Machine Learning","NLP"], hint:"Think about parallelization and long-range dependencies.", expected_keywords:["query","key","value","self-attention","parallelization"] },
    ],
  };
  return bank[difficulty] || bank.medium;
}
