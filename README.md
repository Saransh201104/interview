# AI-Powered One-to-One Interview Assistant

A full-stack application that simulates a real AI interviewer — it reads your
resume, generates tailored questions, asks them via an AI avatar with voice,
evaluates your answers in real time, and produces a final performance report.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        FRONTEND (React)                      │
│  ┌──────────┐  ┌─────────────┐  ┌──────────┐  ┌─────────┐ │
│  │  Avatar  │  │QuestionDisp │  │  Voice   │  │  Timer  │ │
│  │ Three.js │  │  .jsx       │  │Recorder  │  │  .jsx   │ │
│  └──────────┘  └─────────────┘  └──────────┘  └─────────┘ │
│                                                              │
│  Pages: upload_resume → interview → report                   │
└──────────────────────────┬──────────────────────────────────┘
                           │ REST API (JSON)
┌──────────────────────────▼──────────────────────────────────┐
│                    BACKEND (FastAPI / Python)                 │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ Resume Parser│  │  Question    │  │  Answer Analyzer │  │
│  │  pdfplumber  │  │  Generator   │  │   GPT-4 Scoring  │  │
│  │  spaCy NLP   │  │  GPT-4 LLM   │  │  Report Builder  │  │
│  └──────────────┘  └──────────────┘  └──────────────────┘  │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐                         │
│  │ Speech-to-   │  │ Text-to-     │                         │
│  │ Text (Whisper│  │ Speech       │                         │
│  │ OpenAI API)  │  │ ElevenLabs / │                         │
│  └──────────────┘  │ OpenAI TTS   │                         │
│                    └──────────────┘                         │
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│                    DATABASE (SQLite / PostgreSQL)             │
│  users │ interviews │ questions │ reports                    │
└─────────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
AI-Interview-Assistant/
├── backend/
│   ├── main.py                    ← FastAPI app + all routes
│   ├── requirements.txt
│   ├── .env.example
│   ├── database/
│   │   └── models.py              ← DB schema + CRUD layer (SQLite)
│   ├── resume_parser/
│   │   └── parser.py              ← PDF/DOCX parsing + skill extraction
│   ├── question_generator/
│   │   └── generator.py           ← GPT-4 question + follow-up generation
│   ├── answer_analyzer/
│   │   └── analyzer.py            ← GPT-4 answer scoring + report generation
│   └── speech/
│       ├── speech_to_text.py      ← Whisper transcription
│       └── text_to_speech.py      ← ElevenLabs / OpenAI / gTTS synthesis
│
└── frontend/
    ├── package.json
    ├── components/
    │   ├── Avatar.jsx              ← Three.js talking avatar
    │   ├── VoiceRecorder.jsx       ← Web Speech API recorder
    │   ├── QuestionDisplay.jsx     ← Question text + feedback
    │   └── Timer.jsx               ← Countdown timer
    └── pages/
        ├── upload_resume.jsx       ← Resume upload + skill preview
        ├── interview.jsx           ← Main interview room
        └── report.jsx              ← Final performance report
```

---

## Quick Start

### 1. Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Download spaCy language model
python -m spacy download en_core_web_sm

# Configure environment
cp .env.example .env
# Edit .env — add your OPENAI_API_KEY at minimum

# Start the server
uvicorn main:app --reload --port 8000
```

API docs available at: http://localhost:8000/docs

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
# Opens at http://localhost:3000
```

---

## API Reference

| Method | Endpoint                          | Description                        |
|--------|-----------------------------------|------------------------------------|
| POST   | /users                            | Register candidate                 |
| POST   | /upload-resume?user_id=           | Upload + parse resume              |
| POST   | /interviews/start                 | Start interview session            |
| GET    | /interviews/{id}                  | Get session details                |
| POST   | /interviews/{id}/end              | End session + trigger report       |
| GET    | /generate-questions               | Generate questions from skills     |
| POST   | /questions/{id}/followup          | Get follow-up question             |
| POST   | /submit-answer                    | Submit + evaluate answer           |
| POST   | /speech/transcribe                | Audio file → text (Whisper)        |
| POST   | /speech/synthesize                | Text → audio (ElevenLabs/OpenAI)   |
| GET    | /report/{interview_id}            | Get final performance report       |

---

## Environment Variables

| Variable                       | Required | Description                     |
|-------------------------------|----------|---------------------------------|
| OPENAI_API_KEY                | Yes      | GPT-4 + Whisper + TTS           |
| ELEVENLABS_API_KEY            | No       | Best-quality voice synthesis    |
| GOOGLE_APPLICATION_CREDENTIALS| No       | Google Cloud TTS fallback       |
| DB_PATH                       | No       | SQLite path (default: local)    |
| FRONTEND_URL                  | No       | CORS origin                     |

---

## Graceful Fallbacks

Each AI feature degrades gracefully when API keys are missing:

| Feature           | Primary          | Fallback               |
|-------------------|------------------|------------------------|
| Question gen      | GPT-4            | Static question bank   |
| Answer evaluation | GPT-4            | Rubric/keyword scoring |
| Speech-to-text    | OpenAI Whisper   | Local Whisper model    |
| Text-to-speech    | ElevenLabs       | OpenAI TTS → gTTS      |
| Skill extraction  | GPT-4 + spaCy    | Keyword matching       |

The system works end-to-end with only `pip install gtts pdfplumber python-docx`.
