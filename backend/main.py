"""
AI-Powered Interview Assistant - FastAPI Backend
Main application entry point with all routes and middleware.
"""

from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import Optional, List
import uuid
import os
import shutil
from datetime import datetime

# Internal module imports
from resume_parser.parser import ResumeParser
from question_generator.generator import QuestionGenerator
from analysis.analyzer import AnswerAnalyzer
from speech.speech_to_text import SpeechToText
from speech.text_to_speech import TextToSpeech
from models import (
    DatabaseManager, UserModel, InterviewModel,
    QuestionModel, ReportModel
)

# ─────────────────────────────────────────────
# App Initialization
# ─────────────────────────────────────────────
app = FastAPI(
    title="AI Interview Assistant API",
    description="Backend for AI-powered one-to-one interview simulation",
    version="1.0.0"
)

# CORS — allow frontend (localhost:3000) to call the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Upload directory
UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Singletons
resume_parser    = ResumeParser()
question_gen     = QuestionGenerator()
answer_analyzer  = AnswerAnalyzer()
stt              = SpeechToText()
tts              = TextToSpeech()
db               = DatabaseManager()


# ─────────────────────────────────────────────
# Pydantic Request / Response Models
# ─────────────────────────────────────────────
class UserCreate(BaseModel):
    name: str
    email: str

class StartInterviewRequest(BaseModel):
    user_id: str
    difficulty: Optional[str] = "medium"   # easy | medium | hard

class SubmitAnswerRequest(BaseModel):
    interview_id: str
    question_id: str
    question_text: str
    answer_text: str
    time_taken_seconds: Optional[int] = 0

class GenerateAudioRequest(BaseModel):
    text: str
    voice_id: Optional[str] = "default"

class TranscribeRequest(BaseModel):
    interview_id: str
    question_id: str


# ─────────────────────────────────────────────
# Health Check
# ─────────────────────────────────────────────
@app.get("/", tags=["Health"])
async def root():
    return {"status": "ok", "message": "AI Interview Assistant API is running"}

@app.get("/health", tags=["Health"])
async def health_check():
    return {
        "status": "healthy",
        "timestamp": datetime.utcnow().isoformat(),
        "version": "1.0.0"
    }


# ─────────────────────────────────────────────
# User Routes
# ─────────────────────────────────────────────
@app.post("/users", tags=["Users"])
async def create_user(user: UserCreate):
    """Register a new candidate user."""
    user_id = str(uuid.uuid4())
    new_user = UserModel(
        id=user_id,
        name=user.name,
        email=user.email,
        resume_path=None
    )
    saved = db.save_user(new_user)
    return {"user_id": user_id, "name": user.name, "email": user.email}


@app.get("/users/{user_id}", tags=["Users"])
async def get_user(user_id: str):
    """Fetch user by ID."""
    user = db.get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


# ─────────────────────────────────────────────
# Resume Routes
# ─────────────────────────────────────────────
@app.post("/upload-resume", tags=["Resume"])
async def upload_resume(user_id: str, file: UploadFile = File(...)):
    """
    Upload a PDF or DOCX resume.
    Extracts skills and domain using NLP.
    Returns structured skills JSON.
    """
    # Validate file type
    allowed_types = ["application/pdf",
                     "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]
    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail="Only PDF or DOCX files are supported"
        )

    # Save to disk
    file_path = os.path.join(UPLOAD_DIR, f"{user_id}_{file.filename}")
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    # Parse resume
    parsed = resume_parser.parse(file_path)

    # Update user record with resume path
    db.update_user_resume(user_id, file_path)

    return {
        "user_id": user_id,
        "file_name": file.filename,
        "file_path": file_path,
        "extracted": parsed   # { skills: [...], domain: "..." }
    }


# ─────────────────────────────────────────────
# Interview Routes
# ─────────────────────────────────────────────
@app.post("/interviews/start", tags=["Interview"])
async def start_interview(request: StartInterviewRequest):
    """
    Start a new interview session.
    Fetches user's resume skills and generates the first question set.
    """
    user = db.get_user(request.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not user.get("resume_path"):
        raise HTTPException(status_code=400, detail="Please upload a resume first")

    # Re-parse resume to get latest skills
    parsed = resume_parser.parse(user["resume_path"])
    skills = parsed.get("skills", [])
    domain = parsed.get("domain", "General")

    # Generate initial question batch (5 questions)
    questions = question_gen.generate(
        skills=skills,
        difficulty=request.difficulty,
        count=5
    )

    # Persist interview
    interview_id = str(uuid.uuid4())
    interview = InterviewModel(
        interview_id=interview_id,
        user_id=request.user_id,
        date=datetime.utcnow().isoformat(),
        duration=0,
        score=0.0
    )
    db.save_interview(interview)

    # Persist questions
    question_records = []
    for idx, q_text in enumerate(questions):
        q_id = str(uuid.uuid4())
        q_record = QuestionModel(
            question_id=q_id,
            interview_id=interview_id,
            question_text=q_text,
            user_answer="",
            ai_score=0.0
        )
        db.save_question(q_record)
        question_records.append({"question_id": q_id, "question_text": q_text})

    return {
        "interview_id": interview_id,
        "user_id": request.user_id,
        "domain": domain,
        "skills": skills,
        "difficulty": request.difficulty,
        "questions": question_records,
        "total_questions": len(question_records)
    }


@app.get("/interviews/{interview_id}", tags=["Interview"])
async def get_interview(interview_id: str):
    """Get interview session details."""
    interview = db.get_interview(interview_id)
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")
    return interview


@app.post("/interviews/{interview_id}/end", tags=["Interview"])
async def end_interview(interview_id: str, duration_seconds: int = 0):
    """
    End the interview session.
    Triggers final report generation.
    """
    interview = db.get_interview(interview_id)
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found")

    questions = db.get_questions_by_interview(interview_id)

    # Calculate aggregate score
    scores = [q.get("ai_score", 0) for q in questions if q.get("ai_score")]
    avg_score = round(sum(scores) / len(scores), 2) if scores else 0.0

    # Update interview record
    db.update_interview(interview_id, duration=duration_seconds, score=avg_score)

    # Generate and save full report
    report = answer_analyzer.generate_report(questions, avg_score)
    report_id = str(uuid.uuid4())
    report_record = ReportModel(
        report_id=report_id,
        interview_id=interview_id,
        strengths=report["strengths"],
        weaknesses=report["weaknesses"],
        recommendations=report["recommendations"]
    )
    db.save_report(report_record)

    return {
        "interview_id": interview_id,
        "duration_seconds": duration_seconds,
        "final_score": avg_score,
        "report_id": report_id,
        "report": report
    }


# ─────────────────────────────────────────────
# Question Routes
# ─────────────────────────────────────────────
@app.get("/generate-questions", tags=["Questions"])
async def generate_questions(
    skills: str,
    difficulty: str = "medium",
    count: int = 5
):
    """
    On-demand question generation endpoint.
    skills: comma-separated list e.g. "Python,ML,SQL"
    """
    skill_list = [s.strip() for s in skills.split(",") if s.strip()]
    if not skill_list:
        raise HTTPException(status_code=400, detail="Provide at least one skill")

    questions = question_gen.generate(
        skills=skill_list,
        difficulty=difficulty,
        count=count
    )
    return {"skills": skill_list, "difficulty": difficulty, "questions": questions}


@app.post("/questions/{question_id}/followup", tags=["Questions"])
async def generate_followup(question_id: str, user_answer: str):
    """
    Generate a contextual follow-up question based on user's previous answer.
    """
    question = db.get_question(question_id)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")

    followup = question_gen.generate_followup(
        original_question=question["question_text"],
        user_answer=user_answer
    )
    return {
        "original_question": question["question_text"],
        "user_answer": user_answer,
        "followup_question": followup
    }


# ─────────────────────────────────────────────
# Answer Submission & Evaluation
# ─────────────────────────────────────────────
@app.post("/submit-answer", tags=["Answers"])
async def submit_answer(request: SubmitAnswerRequest):
    """
    Submit a transcribed answer for AI evaluation.
    Returns score, feedback, and follow-up question.
    """
    # Evaluate answer
    evaluation = answer_analyzer.evaluate(
        question=request.question_text,
        answer=request.answer_text
    )

    # Generate follow-up
    followup = question_gen.generate_followup(
        original_question=request.question_text,
        user_answer=request.answer_text
    )

    # Persist answer + score
    db.update_question_answer(
        question_id=request.question_id,
        answer=request.answer_text,
        score=evaluation["score"]
    )

    return {
        "question_id": request.question_id,
        "interview_id": request.interview_id,
        "evaluation": evaluation,    # score, accuracy, feedback, confidence
        "followup_question": followup,
        "time_taken_seconds": request.time_taken_seconds
    }


# ─────────────────────────────────────────────
# Speech Routes
# ─────────────────────────────────────────────
@app.post("/speech/transcribe", tags=["Speech"])
async def transcribe_audio(file: UploadFile = File(...)):
    """
    Accept an audio file and return transcribed text using Whisper.
    Supports: .wav, .mp3, .webm, .ogg
    """
    audio_path = os.path.join(UPLOAD_DIR, f"audio_{uuid.uuid4()}_{file.filename}")
    with open(audio_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    transcript = stt.transcribe(audio_path)

    # Clean up temp audio file
    os.remove(audio_path)

    return {"transcript": transcript, "status": "success"}


@app.post("/speech/synthesize", tags=["Speech"])
async def synthesize_speech(request: GenerateAudioRequest):
    """
    Convert text to speech.
    Returns base64-encoded audio or a URL to the audio file.
    """
    result = tts.synthesize(text=request.text, voice_id=request.voice_id)
    return {"audio": result["audio"], "format": result["format"]}


# ─────────────────────────────────────────────
# Report Routes
# ─────────────────────────────────────────────
@app.get("/report/{interview_id}", tags=["Reports"])
async def get_report(interview_id: str):
    """
    Retrieve the final performance report for an interview.
    """
    report = db.get_report_by_interview(interview_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found. Interview may not have ended yet.")

    interview = db.get_interview(interview_id)
    questions = db.get_questions_by_interview(interview_id)

    return {
        "report": report,
        "interview": interview,
        "questions_summary": [
            {
                "question": q["question_text"],
                "answer": q["user_answer"],
                "score": q["ai_score"]
            }
            for q in questions
        ]
    }


# ─────────────────────────────────────────────
# Run with: uvicorn main:app --reload --port 8000
# ─────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
