"""
database/models.py
──────────────────
Defines all data models and a DatabaseManager that works with
SQLite by default (zero-config dev setup) and can be swapped
for PostgreSQL / MongoDB by changing the connection string.

Schema
──────
  users        – candidate profiles + resume path
  interviews   – one session per interview
  questions    – per-question record with answer & AI score
  reports      – final performance report per interview
"""

import sqlite3
import json
import os
from dataclasses import dataclass, asdict, field
from typing import Optional, List, Dict, Any
from datetime import datetime

# ─────────────────────────────────────────────
# Dataclass Models  (pure Python, no ORM needed)
# ─────────────────────────────────────────────

@dataclass
class UserModel:
    id: str
    name: str
    email: str
    resume_path: Optional[str] = None
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class InterviewModel:
    interview_id: str
    user_id: str
    date: str
    duration: int          # seconds
    score: float           # 0.0 – 10.0
    status: str = "active" # active | completed


@dataclass
class QuestionModel:
    question_id: str
    interview_id: str
    question_text: str
    user_answer: str
    ai_score: float        # 0.0 – 10.0
    order_index: int = 0


@dataclass
class ReportModel:
    report_id: str
    interview_id: str
    strengths: List[str]          # stored as JSON string in SQLite
    weaknesses: List[str]
    recommendations: List[str]
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


# ─────────────────────────────────────────────
# DatabaseManager  –  SQLite CRUD layer
# ─────────────────────────────────────────────

DB_PATH = os.environ.get("DB_PATH", "interview_assistant.db")


class DatabaseManager:
    """
    Lightweight SQLite wrapper.
    Swap the connection string in _get_conn() for PostgreSQL (psycopg2)
    or MongoDB (pymongo) without changing calling code.
    """

    def __init__(self, db_path: str = DB_PATH):
        self.db_path = db_path
        self._init_db()

    # ── Connection ───────────────────────────
    def _get_conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row          # rows behave like dicts
        conn.execute("PRAGMA journal_mode=WAL")  # safe concurrent writes
        return conn

    # ── Schema Bootstrap ─────────────────────
    def _init_db(self):
        """Create all tables if they don't exist."""
        ddl = """
        CREATE TABLE IF NOT EXISTS users (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            email       TEXT NOT NULL UNIQUE,
            resume_path TEXT,
            created_at  TEXT
        );

        CREATE TABLE IF NOT EXISTS interviews (
            interview_id TEXT PRIMARY KEY,
            user_id      TEXT NOT NULL,
            date         TEXT NOT NULL,
            duration     INTEGER DEFAULT 0,
            score        REAL    DEFAULT 0.0,
            status       TEXT    DEFAULT 'active',
            FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS questions (
            question_id   TEXT PRIMARY KEY,
            interview_id  TEXT NOT NULL,
            question_text TEXT NOT NULL,
            user_answer   TEXT DEFAULT '',
            ai_score      REAL DEFAULT 0.0,
            order_index   INTEGER DEFAULT 0,
            FOREIGN KEY (interview_id) REFERENCES interviews(interview_id)
        );

        CREATE TABLE IF NOT EXISTS reports (
            report_id       TEXT PRIMARY KEY,
            interview_id    TEXT NOT NULL UNIQUE,
            strengths       TEXT,   -- JSON array
            weaknesses      TEXT,   -- JSON array
            recommendations TEXT,   -- JSON array
            created_at      TEXT,
            FOREIGN KEY (interview_id) REFERENCES interviews(interview_id)
        );
        """
        with self._get_conn() as conn:
            conn.executescript(ddl)

    # ── Helper ────────────────────────────────
    def _row_to_dict(self, row) -> Optional[Dict[str, Any]]:
        return dict(row) if row else None

    # ════════════════════════════════════════
    # USER CRUD
    # ════════════════════════════════════════
    def save_user(self, user: UserModel) -> Dict:
        sql = """
            INSERT INTO users (id, name, email, resume_path, created_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name=excluded.name,
                email=excluded.email
        """
        with self._get_conn() as conn:
            conn.execute(sql, (
                user.id, user.name, user.email,
                user.resume_path, user.created_at
            ))
        return asdict(user)

    def get_user(self, user_id: str) -> Optional[Dict]:
        sql = "SELECT * FROM users WHERE id = ?"
        with self._get_conn() as conn:
            row = conn.execute(sql, (user_id,)).fetchone()
        return self._row_to_dict(row)

    def get_user_by_email(self, email: str) -> Optional[Dict]:
        sql = "SELECT * FROM users WHERE email = ?"
        with self._get_conn() as conn:
            row = conn.execute(sql, (email,)).fetchone()
        return self._row_to_dict(row)

    def update_user_resume(self, user_id: str, resume_path: str) -> bool:
        sql = "UPDATE users SET resume_path = ? WHERE id = ?"
        with self._get_conn() as conn:
            conn.execute(sql, (resume_path, user_id))
        return True

    # ════════════════════════════════════════
    # INTERVIEW CRUD
    # ════════════════════════════════════════
    def save_interview(self, interview: InterviewModel) -> Dict:
        sql = """
            INSERT INTO interviews
                (interview_id, user_id, date, duration, score, status)
            VALUES (?, ?, ?, ?, ?, ?)
        """
        with self._get_conn() as conn:
            conn.execute(sql, (
                interview.interview_id, interview.user_id,
                interview.date, interview.duration,
                interview.score, interview.status
            ))
        return asdict(interview)

    def get_interview(self, interview_id: str) -> Optional[Dict]:
        sql = "SELECT * FROM interviews WHERE interview_id = ?"
        with self._get_conn() as conn:
            row = conn.execute(sql, (interview_id,)).fetchone()
        return self._row_to_dict(row)

    def get_interviews_by_user(self, user_id: str) -> List[Dict]:
        sql = "SELECT * FROM interviews WHERE user_id = ? ORDER BY date DESC"
        with self._get_conn() as conn:
            rows = conn.execute(sql, (user_id,)).fetchall()
        return [dict(r) for r in rows]

    def update_interview(self, interview_id: str, duration: int, score: float) -> bool:
        sql = """
            UPDATE interviews
            SET duration = ?, score = ?, status = 'completed'
            WHERE interview_id = ?
        """
        with self._get_conn() as conn:
            conn.execute(sql, (duration, score, interview_id))
        return True

    # ════════════════════════════════════════
    # QUESTION CRUD
    # ════════════════════════════════════════
    def save_question(self, question: QuestionModel) -> Dict:
        sql = """
            INSERT INTO questions
                (question_id, interview_id, question_text,
                 user_answer, ai_score, order_index)
            VALUES (?, ?, ?, ?, ?, ?)
        """
        with self._get_conn() as conn:
            conn.execute(sql, (
                question.question_id, question.interview_id,
                question.question_text, question.user_answer,
                question.ai_score, question.order_index
            ))
        return asdict(question)

    def get_question(self, question_id: str) -> Optional[Dict]:
        sql = "SELECT * FROM questions WHERE question_id = ?"
        with self._get_conn() as conn:
            row = conn.execute(sql, (question_id,)).fetchone()
        return self._row_to_dict(row)

    def get_questions_by_interview(self, interview_id: str) -> List[Dict]:
        sql = """
            SELECT * FROM questions
            WHERE interview_id = ?
            ORDER BY order_index ASC
        """
        with self._get_conn() as conn:
            rows = conn.execute(sql, (interview_id,)).fetchall()
        return [dict(r) for r in rows]

    def update_question_answer(
        self, question_id: str, answer: str, score: float
    ) -> bool:
        sql = """
            UPDATE questions
            SET user_answer = ?, ai_score = ?
            WHERE question_id = ?
        """
        with self._get_conn() as conn:
            conn.execute(sql, (answer, score, question_id))
        return True

    # ════════════════════════════════════════
    # REPORT CRUD
    # ════════════════════════════════════════
    def save_report(self, report: ReportModel) -> Dict:
        sql = """
            INSERT INTO reports
                (report_id, interview_id, strengths,
                 weaknesses, recommendations, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(interview_id) DO UPDATE SET
                strengths=excluded.strengths,
                weaknesses=excluded.weaknesses,
                recommendations=excluded.recommendations
        """
        with self._get_conn() as conn:
            conn.execute(sql, (
                report.report_id,
                report.interview_id,
                json.dumps(report.strengths),
                json.dumps(report.weaknesses),
                json.dumps(report.recommendations),
                report.created_at
            ))
        return asdict(report)

    def get_report(self, report_id: str) -> Optional[Dict]:
        sql = "SELECT * FROM reports WHERE report_id = ?"
        with self._get_conn() as conn:
            row = conn.execute(sql, (report_id,)).fetchone()
        if not row:
            return None
        d = dict(row)
        # Deserialize JSON arrays
        d["strengths"]       = json.loads(d["strengths"] or "[]")
        d["weaknesses"]      = json.loads(d["weaknesses"] or "[]")
        d["recommendations"] = json.loads(d["recommendations"] or "[]")
        return d

    def get_report_by_interview(self, interview_id: str) -> Optional[Dict]:
        sql = "SELECT * FROM reports WHERE interview_id = ?"
        with self._get_conn() as conn:
            row = conn.execute(sql, (interview_id,)).fetchone()
        if not row:
            return None
        d = dict(row)
        d["strengths"]       = json.loads(d["strengths"] or "[]")
        d["weaknesses"]      = json.loads(d["weaknesses"] or "[]")
        d["recommendations"] = json.loads(d["recommendations"] or "[]")
        return d

    # ── Utility ───────────────────────────────
    def list_all_interviews(self) -> List[Dict]:
        sql = "SELECT * FROM interviews ORDER BY date DESC"
        with self._get_conn() as conn:
            rows = conn.execute(sql).fetchall()
        return [dict(r) for r in rows]

    def delete_interview(self, interview_id: str) -> bool:
        """Cascade-delete interview + its questions + its report."""
        with self._get_conn() as conn:
            conn.execute("DELETE FROM reports   WHERE interview_id = ?", (interview_id,))
            conn.execute("DELETE FROM questions WHERE interview_id = ?", (interview_id,))
            conn.execute("DELETE FROM interviews WHERE interview_id = ?", (interview_id,))
        return True
