"""
answer_analyzer/analyzer.py
────────────────────────────
Evaluates a candidate's spoken answer against the question using GPT-4.
Also generates the final interview performance report.

Evaluation Output Schema
─────────────────────────
{
  "score":      8,          # 0–10
  "accuracy":   "correct",  # correct | partial | incorrect
  "feedback":   "...",
  "confidence": "high"      # high | medium | low
}

Report Schema
─────────────
{
  "overall_score":  7.5,
  "strengths":      [...],
  "weaknesses":     [...],
  "recommendations":[...]
}
"""

import os
import re
import json
from typing import List, Dict, Any, Optional

try:
    from openai import OpenAI
    openai_client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY", ""))
    OPENAI_AVAILABLE = bool(os.environ.get("OPENAI_API_KEY"))
except ImportError:
    OPENAI_AVAILABLE = False


# ─────────────────────────────────────────────
# Rubric-Based Scoring  (GPT fallback)
# ─────────────────────────────────────────────
def _rubric_score(question: str, answer: str) -> Dict[str, Any]:
    """
    Lightweight keyword-presence scoring when GPT is unavailable.
    Returns a score from 0–10 based on answer length and keyword overlap.
    """
    # Signal words that suggest a quality answer
    quality_signals = [
        "because", "for example", "such as", "in other words",
        "complexity", "trade-off", "however", "therefore",
        "implementation", "use case", "scenario", "advantage",
        "disadvantage", "performance", "memory", "time complexity",
    ]

    answer_lower = answer.lower()
    word_count = len(answer.split())

    # Base score from length
    if word_count < 10:
        base = 2
    elif word_count < 30:
        base = 4
    elif word_count < 60:
        base = 6
    else:
        base = 7

    # Bonus for quality signals
    bonus = sum(1 for s in quality_signals if s in answer_lower)
    score = min(10, base + bonus)

    # Determine accuracy label
    if score >= 7:
        accuracy = "correct"
        confidence = "high"
        feedback = "Good answer with solid explanation."
    elif score >= 4:
        accuracy = "partial"
        confidence = "medium"
        feedback = "Partially correct — consider adding more depth and examples."
    else:
        accuracy = "incorrect"
        confidence = "low"
        feedback = "Answer appears incomplete or off-topic. Review the concept and try again."

    return {
        "score": score,
        "accuracy": accuracy,
        "feedback": feedback,
        "confidence": confidence
    }


# ─────────────────────────────────────────────
# AnswerAnalyzer
# ─────────────────────────────────────────────
class AnswerAnalyzer:
    """
    Evaluates individual answers and synthesizes final reports.

    Usage:
        analyzer = AnswerAnalyzer()
        result  = analyzer.evaluate(question, answer)
        report  = analyzer.generate_report(questions_list, avg_score)
    """

    # ── Single-Answer Evaluation ─────────────
    def _gpt_evaluate(self, question: str, answer: str) -> Dict[str, Any]:
        prompt = f"""
You are a strict but fair technical interview evaluator.

Evaluate the following candidate answer and return ONLY a JSON object.

Question: {question}
Candidate Answer: {answer}

Score the answer on these dimensions:
1. Concept correctness  (Is the answer technically accurate?)
2. Explanation clarity  (Is it well explained?)
3. Communication quality (Is it concise and professional?)

Return this EXACT JSON structure (no markdown, no extra text):
{{
  "score":      <integer 0-10>,
  "accuracy":   "<correct|partial|incorrect>",
  "feedback":   "<2-3 sentences of specific, actionable feedback>",
  "confidence": "<high|medium|low>"
}}

Scoring guide:
  9-10 = Excellent, near-perfect
  7-8  = Good, minor gaps
  5-6  = Partial, key concepts present but lacks depth
  3-4  = Weak, fundamental misunderstandings
  0-2  = Wrong or no answer
"""
        try:
            resp = openai_client.chat.completions.create(
                model="gpt-4",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=400,
                temperature=0.3
            )
            raw = resp.choices[0].message.content.strip()
            raw = re.sub(r"```json|```", "", raw).strip()
            result = json.loads(raw)

            # Ensure all required keys exist
            return {
                "score":      int(result.get("score", 5)),
                "accuracy":   result.get("accuracy", "partial"),
                "feedback":   result.get("feedback", ""),
                "confidence": result.get("confidence", "medium")
            }
        except Exception as e:
            print(f"[AnswerAnalyzer] GPT evaluation failed: {e}")
            return {}

    def evaluate(self, question: str, answer: str) -> Dict[str, Any]:
        """
        Evaluate a single answer.

        Args:
            question: The interview question asked
            answer:   The candidate's transcribed answer

        Returns:
            { score, accuracy, feedback, confidence }
        """
        # Guard against empty answers
        if not answer or len(answer.strip()) < 5:
            return {
                "score":      0,
                "accuracy":   "incorrect",
                "feedback":   "No answer provided.",
                "confidence": "low"
            }

        if OPENAI_AVAILABLE:
            result = self._gpt_evaluate(question, answer)
            if result:
                return result

        # Fallback to rubric scoring
        return _rubric_score(question, answer)

    # ── Batch Evaluation ─────────────────────
    def evaluate_batch(
        self,
        qa_pairs: List[Dict[str, str]]
    ) -> List[Dict[str, Any]]:
        """
        Evaluate multiple Q&A pairs.
        qa_pairs = [{"question": "...", "answer": "..."}, ...]
        """
        return [
            self.evaluate(pair["question"], pair["answer"])
            for pair in qa_pairs
        ]

    # ── Final Report Generation ──────────────
    def _gpt_report(
        self,
        questions: List[Dict],
        avg_score: float
    ) -> Dict[str, Any]:
        """Use GPT-4 to generate a rich narrative report."""
        qa_summary = "\n".join([
            f"Q: {q.get('question_text', '')}\n"
            f"A: {q.get('user_answer', '')}\n"
            f"Score: {q.get('ai_score', 0)}/10"
            for q in questions
        ])

        prompt = f"""
You are a senior technical interviewer writing a post-interview performance report.

Overall Score: {avg_score}/10

Interview Q&A Summary:
{qa_summary}

Generate a structured performance report. Return ONLY this JSON (no markdown):
{{
  "strengths":      ["<specific strength 1>", "<specific strength 2>", "<specific strength 3>"],
  "weaknesses":     ["<specific weakness 1>", "<specific weakness 2>"],
  "recommendations":["<study topic 1>", "<study topic 2>", "<study topic 3>"],
  "summary":        "<2-3 sentence overall assessment>"
}}

Make feedback specific to the answers given, not generic.
"""
        try:
            resp = openai_client.chat.completions.create(
                model="gpt-4",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=600,
                temperature=0.4
            )
            raw = resp.choices[0].message.content.strip()
            raw = re.sub(r"```json|```", "", raw).strip()
            return json.loads(raw)
        except Exception as e:
            print(f"[AnswerAnalyzer] GPT report generation failed: {e}")
            return {}

    def _static_report(
        self,
        questions: List[Dict],
        avg_score: float
    ) -> Dict[str, Any]:
        """
        Generate a basic report from score thresholds when GPT is unavailable.
        """
        high_score_qs = [q for q in questions if q.get("ai_score", 0) >= 7]
        low_score_qs  = [q for q in questions if q.get("ai_score", 0) < 5]

        strengths = []
        if high_score_qs:
            strengths.append(f"Strong performance on {len(high_score_qs)} question(s)")
        if avg_score >= 7:
            strengths.append("Clear and structured communication style")
            strengths.append("Demonstrates solid foundational knowledge")
        elif avg_score >= 5:
            strengths.append("Shows understanding of core concepts")

        weaknesses = []
        if low_score_qs:
            weaknesses.append(f"Struggled with {len(low_score_qs)} question(s)")
        if avg_score < 6:
            weaknesses.append("Answers lacked depth and technical detail")
        if avg_score < 4:
            weaknesses.append("Fundamental concepts need reinforcement")

        recommendations = [
            "Practice coding problems on LeetCode or HackerRank",
            "Review system design fundamentals (Grokking the System Design Interview)",
            "Study data structures: trees, graphs, and dynamic programming",
        ]

        summary = (
            f"Candidate scored {avg_score}/10 overall. "
            + ("Strong performance — ready for next rounds." if avg_score >= 7
               else "Needs improvement in key areas before progressing.")
        )

        return {
            "strengths":       strengths or ["Attempted all questions"],
            "weaknesses":      weaknesses or ["No major weaknesses identified"],
            "recommendations": recommendations,
            "summary":         summary
        }

    def generate_report(
        self,
        questions: List[Dict],
        avg_score: float
    ) -> Dict[str, Any]:
        """
        Generate the final interview performance report.

        Args:
            questions: List of question records (with user_answer & ai_score)
            avg_score: Pre-computed average score (0–10)

        Returns:
            {
              "overall_score":   7.5,
              "strengths":       [...],
              "weaknesses":      [...],
              "recommendations": [...],
              "summary":         "..."
            }
        """
        if OPENAI_AVAILABLE:
            report = self._gpt_report(questions, avg_score)
            if report:
                report["overall_score"] = avg_score
                return report

        report = self._static_report(questions, avg_score)
        report["overall_score"] = avg_score
        return report
