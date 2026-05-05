/**
 * VoiceRecorder.jsx
 * ──────────────────
 * Handles all voice input:
 *  - Web Speech API for real-time transcription
 *  - MediaRecorder API to capture WebM blob → send to Whisper backend
 *  - AudioContext analyser for live amplitude (feeds Avatar lip-sync)
 *  - Animated waveform visualizer during recording
 *  - Transcript display with confidence indicator
 */

import { useState, useRef, useCallback, useEffect } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/* ─── props ───────────────────────────────────────────────────────────────
   onTranscript  : (text: string) => void   – called with final transcript
   onAudioLevel  : (level: number) => void  – 0-1 amplitude (for Avatar)
   disabled      : bool                     – lock during speaking
   ─────────────────────────────────────────────────────────────────────── */
export default function VoiceRecorder({ onTranscript, onAudioLevel, disabled = false }) {
  const [state, setState] = useState("idle"); // idle | recording | processing | done | error
  const [transcript, setTranscript]   = useState("");
  const [partialText, setPartialText] = useState("");
  const [audioLevels, setAudioLevels] = useState(new Array(32).fill(0));
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [errorMsg, setErrorMsg]           = useState("");

  // Refs
  const recognitionRef  = useRef(null);
  const mediaRecRef     = useRef(null);
  const audioCtxRef     = useRef(null);
  const analyserRef     = useRef(null);
  const streamRef       = useRef(null);
  const audioChunksRef  = useRef([]);
  const levelTimerRef   = useRef(null);
  const timerRef        = useRef(null);
  const finalTextRef    = useRef("");

  // ── Cleanup on unmount ──────────────────────────────────────────────
  useEffect(() => {
    return () => {
      stopRecording();
      clearInterval(timerRef.current);
      clearInterval(levelTimerRef.current);
    };
  }, []);

  // ── Web Speech API setup ────────────────────────────────────────────
  const initSpeechRecognition = useCallback(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return null;

    const recognition = new SpeechRecognition();
    recognition.continuous      = true;
    recognition.interimResults  = true;
    recognition.lang            = "en-US";
    recognition.maxAlternatives = 1;

    recognition.onresult = (e) => {
      let interim = "";
      let final   = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t + " ";
        else interim += t;
      }
      if (final) {
        finalTextRef.current += final;
        setTranscript(finalTextRef.current.trim());
      }
      setPartialText(interim);
    };

    recognition.onerror = (e) => {
      if (e.error !== "no-speech") {
        console.warn("Speech recognition error:", e.error);
      }
    };

    return recognition;
  }, []);

  // ── Audio level analyser ────────────────────────────────────────────
  const startAudioAnalysis = useCallback((stream) => {
    const ctx      = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = ctx.createAnalyser();
    analyser.fftSize            = 64;
    analyser.smoothingTimeConstant = 0.7;

    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);

    audioCtxRef.current  = ctx;
    analyserRef.current  = analyser;

    const data = new Uint8Array(analyser.frequencyBinCount);

    levelTimerRef.current = setInterval(() => {
      analyser.getByteFrequencyData(data);
      const bars = Array.from(data.slice(0, 32)).map(v => v / 255);
      setAudioLevels(bars);
      const avg = bars.reduce((a, b) => a + b, 0) / bars.length;
      onAudioLevel?.(avg);
    }, 50);
  }, [onAudioLevel]);

  // ── Start recording ─────────────────────────────────────────────────
  const startRecording = useCallback(async () => {
    if (disabled || state === "recording") return;

    setErrorMsg("");
    finalTextRef.current = "";
    setTranscript("");
    setPartialText("");
    audioChunksRef.current = [];
    setRecordSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // MediaRecorder for Whisper fallback
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus" : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      mediaRecRef.current = recorder;
      recorder.start(250); // collect every 250ms

      // Audio level visualisation
      startAudioAnalysis(stream);

      // Web Speech API (real-time transcript)
      const recognition = initSpeechRecognition();
      if (recognition) {
        recognitionRef.current = recognition;
        recognition.start();
      }

      // Timer
      timerRef.current = setInterval(() => {
        setRecordSeconds(s => s + 1);
      }, 1000);

      setState("recording");
    } catch (err) {
      setErrorMsg("Microphone access denied. Please allow microphone access.");
      setState("error");
    }
  }, [disabled, state, startAudioAnalysis, initSpeechRecognition]);

  // ── Stop recording ──────────────────────────────────────────────────
  const stopRecording = useCallback(() => {
    // Stop speech recognition
    try { recognitionRef.current?.stop(); } catch (_) {}
    recognitionRef.current = null;

    // Stop media recorder
    try { mediaRecRef.current?.stop(); } catch (_) {}

    // Stop stream tracks
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;

    // Stop audio context
    try { audioCtxRef.current?.close(); } catch (_) {}
    audioCtxRef.current = null;

    // Clear timers
    clearInterval(timerRef.current);
    clearInterval(levelTimerRef.current);

    // Reset levels
    setAudioLevels(new Array(32).fill(0));
    onAudioLevel?.(0);
  }, [onAudioLevel]);

  // ── Submit answer ───────────────────────────────────────────────────
  const submitAnswer = useCallback(async () => {
    if (state !== "recording") return;

    setState("processing");
    stopRecording();

    // Use Web Speech transcript if available
    const webSpeechText = finalTextRef.current.trim();

    if (webSpeechText) {
      setTranscript(webSpeechText);
      setState("done");
      onTranscript?.(webSpeechText);
      return;
    }

    // Fallback: send audio blob to Whisper backend
    try {
      await new Promise(r => setTimeout(r, 400)); // let recorder flush
      const blob     = new Blob(audioChunksRef.current, { type: "audio/webm" });
      const formData = new FormData();
      formData.append("file", blob, "answer.webm");

      const res = await fetch(`${API_BASE}/speech/transcribe`, {
        method: "POST",
        body:   formData,
      });

      if (!res.ok) throw new Error("Transcription failed");
      const { transcript: text } = await res.json();
      setTranscript(text || "(no speech detected)");
      setState("done");
      onTranscript?.(text || "");
    } catch (err) {
      setErrorMsg("Transcription failed. Please try again.");
      setState("error");
    }
  }, [state, stopRecording, onTranscript]);

  // ── Reset for next answer ───────────────────────────────────────────
  const reset = useCallback(() => {
    setTranscript("");
    setPartialText("");
    setRecordSeconds(0);
    setErrorMsg("");
    finalTextRef.current = "";
    audioChunksRef.current = [];
    setState("idle");
  }, []);

  // ── Helpers ─────────────────────────────────────────────────────────
  const formatTime = (s) => `${String(Math.floor(s / 60)).padStart(2,"0")}:${String(s % 60).padStart(2,"0")}`;

  const barHeights = audioLevels.map(v =>
    state === "recording" ? Math.max(4, Math.round(v * 52)) : 4
  );

  // ── Render ───────────────────────────────────────────────────────────
  return (
    <div className="recorder-root">

      {/* ── Waveform visualizer ──────────────────────────────────────── */}
      <div className="waveform" aria-hidden>
        {barHeights.map((h, i) => (
          <div
            key={i}
            className={`bar ${state === "recording" ? "active" : ""}`}
            style={{ height: h + "px", animationDelay: `${i * 20}ms` }}
          />
        ))}
      </div>

      {/* ── Main record button ───────────────────────────────────────── */}
      <div className="button-area">
        {state === "idle" && (
          <button
            className="btn-record"
            onClick={startRecording}
            disabled={disabled}
            aria-label="Start recording"
          >
            <MicIcon />
            <span>Record Answer</span>
          </button>
        )}

        {state === "recording" && (
          <div className="recording-controls">
            <div className="rec-indicator">
              <span className="rec-dot" />
              <span className="rec-timer">{formatTime(recordSeconds)}</span>
            </div>
            <button className="btn-stop" onClick={submitAnswer} aria-label="Stop and submit">
              <StopIcon />
              <span>Submit Answer</span>
            </button>
          </div>
        )}

        {state === "processing" && (
          <div className="processing-indicator">
            <Spinner />
            <span>Transcribing…</span>
          </div>
        )}

        {state === "done" && (
          <button className="btn-redo" onClick={reset} aria-label="Record again">
            <RedoIcon />
            <span>Record Again</span>
          </button>
        )}

        {state === "error" && (
          <button className="btn-redo" onClick={reset}>
            <span>↩ Retry</span>
          </button>
        )}
      </div>

      {/* ── Live partial transcript ──────────────────────────────────── */}
      {(partialText || state === "recording") && state !== "done" && (
        <div className="transcript-live">
          <span className="transcript-cursor" />
          <span className="partial-text">{partialText || "Listening…"}</span>
        </div>
      )}

      {/* ── Final transcript ─────────────────────────────────────────── */}
      {transcript && state === "done" && (
        <div className="transcript-final">
          <div className="transcript-header">
            <CheckIcon /> <span>Your Answer</span>
          </div>
          <p className="transcript-text">"{transcript}"</p>
        </div>
      )}

      {/* ── Error message ────────────────────────────────────────────── */}
      {errorMsg && (
        <div className="error-msg">⚠ {errorMsg}</div>
      )}

      <style>{`
        .recorder-root {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 20px;
          padding: 24px;
          width: 100%;
        }

        /* Waveform */
        .waveform {
          display: flex;
          align-items: center;
          gap: 3px;
          height: 60px;
        }
        .bar {
          width: 3px;
          background: #334155;
          border-radius: 2px;
          transition: height 0.05s ease, background 0.3s ease;
        }
        .bar.active {
          background: #38bdf8;
          animation: barGlow 2s ease-in-out infinite;
        }
        @keyframes barGlow {
          0%, 100% { box-shadow: none; }
          50%       { box-shadow: 0 0 6px #38bdf8; }
        }

        /* Buttons */
        .btn-record, .btn-stop, .btn-redo {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 14px 32px;
          border-radius: 12px;
          border: none;
          font-family: 'DM Mono', monospace;
          font-size: 14px;
          font-weight: 600;
          letter-spacing: 0.06em;
          cursor: pointer;
          transition: all 0.2s ease;
          text-transform: uppercase;
        }
        .btn-record {
          background: linear-gradient(135deg, #0369a1, #0ea5e9);
          color: #fff;
          box-shadow: 0 4px 20px rgba(14,165,233,0.3);
        }
        .btn-record:hover:not(:disabled) {
          transform: translateY(-2px);
          box-shadow: 0 8px 30px rgba(14,165,233,0.45);
        }
        .btn-record:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }
        .btn-stop {
          background: linear-gradient(135deg, #be123c, #f43f5e);
          color: #fff;
          box-shadow: 0 4px 20px rgba(244,63,94,0.3);
        }
        .btn-stop:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 30px rgba(244,63,94,0.45);
        }
        .btn-redo {
          background: #1e293b;
          color: #94a3b8;
          border: 1px solid #334155;
        }
        .btn-redo:hover {
          background: #273549;
          color: #cbd5e1;
        }

        /* Recording controls */
        .recording-controls {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }
        .rec-indicator {
          display: flex;
          align-items: center;
          gap: 8px;
          font-family: 'DM Mono', monospace;
          font-size: 13px;
          color: #f43f5e;
        }
        .rec-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #f43f5e;
          animation: recBlink 1s ease-in-out infinite;
        }
        @keyframes recBlink {
          0%, 100% { opacity: 1; }
          50%       { opacity: 0.2; }
        }
        .rec-timer { letter-spacing: 0.1em; }

        /* Processing */
        .processing-indicator {
          display: flex;
          align-items: center;
          gap: 12px;
          color: #64748b;
          font-family: 'DM Mono', monospace;
          font-size: 13px;
        }

        /* Transcript */
        .transcript-live {
          display: flex;
          align-items: flex-start;
          gap: 8px;
          padding: 12px 16px;
          background: rgba(14,165,233,0.06);
          border: 1px dashed #38bdf840;
          border-radius: 10px;
          width: 100%;
          max-width: 520px;
          min-height: 48px;
        }
        .transcript-cursor {
          width: 2px;
          height: 16px;
          background: #38bdf8;
          border-radius: 1px;
          animation: cursorBlink 0.8s ease-in-out infinite;
          flex-shrink: 0;
          margin-top: 2px;
        }
        @keyframes cursorBlink { 0%,100%{opacity:1} 50%{opacity:0} }
        .partial-text {
          font-family: 'DM Mono', monospace;
          font-size: 13px;
          color: #94a3b8;
          line-height: 1.6;
        }
        .transcript-final {
          padding: 16px;
          background: rgba(52,211,153,0.06);
          border: 1px solid #34d39930;
          border-radius: 12px;
          width: 100%;
          max-width: 520px;
        }
        .transcript-header {
          display: flex;
          align-items: center;
          gap: 6px;
          font-family: 'DM Mono', monospace;
          font-size: 11px;
          color: #34d399;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          margin-bottom: 8px;
        }
        .transcript-text {
          font-family: 'Georgia', serif;
          font-size: 14px;
          color: #cbd5e1;
          line-height: 1.7;
          margin: 0;
          font-style: italic;
        }
        .error-msg {
          color: #f43f5e;
          font-family: 'DM Mono', monospace;
          font-size: 12px;
          text-align: center;
        }

        /* SVG icon sizing */
        .btn-record svg, .btn-stop svg, .btn-redo svg { width:18px; height:18px; }

        /* Spinner */
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

// ── Inline SVG Icons ────────────────────────────────────────────────────────
function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="9" y="2" width="6" height="11" rx="3" />
      <path d="M5 10a7 7 0 0014 0M12 19v4M8 23h8" />
    </svg>
  );
}
function StopIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <rect x="5" y="5" width="14" height="14" rx="2" />
    </svg>
  );
}
function RedoIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M1 4v6h6M23 20v-6h-6" />
      <path d="M20.49 9A9 9 0 1021 12" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
function Spinner() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="2"
      style={{ animation: "spin 1s linear infinite" }}>
      <circle cx="12" cy="12" r="10" strokeOpacity="0.2" />
      <path d="M12 2a10 10 0 0110 10" />
    </svg>
  );
}
