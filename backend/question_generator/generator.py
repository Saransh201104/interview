"""
question_generator/generator.py
────────────────────────────────
Generates tailored interview questions based on candidate skills
and produces dynamic follow-up questions after each user answer.

Strategy
────────
  Primary  : GPT-4 prompt-engineered question generation
  Fallback : Curated static question bank (when no API key)
"""

import os
import re
import json
import random
from typing import List, Dict, Optional

try:
    from openai import OpenAI
    openai_client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY", ""))
    OPENAI_AVAILABLE = bool(os.environ.get("OPENAI_API_KEY"))
except ImportError:
    OPENAI_AVAILABLE = False


# ─────────────────────────────────────────────
# Static Question Bank  (used when GPT unavailable)
# ─────────────────────────────────────────────
STATIC_QUESTIONS: Dict[str, Dict[str, List[str]]] = {
    "Python": {
        "easy": [
            "What is the difference between a list and a tuple in Python?",
            "What are Python decorators and how do you use them?",
            "Explain the concept of list comprehensions with an example.",
        ],
        "medium": [
            "Explain Python's GIL and its impact on multi-threaded programs.",
            "What is the difference between *args and **kwargs?",
            "How does Python's garbage collector work?",
            "What are generators and how do they differ from iterators?",
        ],
        "hard": [
            "Explain Python metaclasses and give a practical use case.",
            "How would you optimize a Python application with performance bottlenecks?",
            "Describe the asyncio event loop and when you'd choose it over threading.",
        ],
    },
    "Machine Learning": {
        "easy": [
            "What is the difference between supervised and unsupervised learning?",
            "Explain what overfitting is and how to prevent it.",
            "What is a confusion matrix and what does it tell you?",
        ],
        "medium": [
            "Explain bias-variance tradeoff with an example.",
            "What is the difference between bagging and boosting?",
            "How does gradient descent work? Describe the update rule.",
            "Explain precision, recall, and F1 score.",
        ],
        "hard": [
            "Derive the backpropagation algorithm for a 2-layer neural network.",
            "Explain attention mechanisms in transformers and why they replaced RNNs.",
            "How would you handle severe class imbalance in a classification problem?",
        ],
    },
    "Web Development": {
        "easy": [
            "What is the difference between HTML, CSS, and JavaScript?",
            "What is the virtual DOM in React and why is it useful?",
            "Explain what REST APIs are.",
        ],
        "medium": [
            "What is the event loop in JavaScript?",
            "Explain React hooks — useState and useEffect.",
            "What is CORS and how do you handle it?",
            "Describe the differences between SQL and NoSQL databases.",
        ],
        "hard": [
            "How would you optimise a React application that re-renders too often?",
            "Explain server-side rendering vs static site generation vs client-side rendering.",
            "Design a scalable real-time notification system.",
        ],
    },
    "Data Structures & Algorithms": {
        "easy": [
            "What is a stack and what is its time complexity for push and pop?",
            "Explain binary search and its time complexity.",
            "What is the difference between BFS and DFS?",
        ],
        "medium": [
            "Explain dynamic programming and give an example problem.",
            "What is a hash collision and how is it resolved?",
            "Explain quicksort and its average vs worst-case complexity.",
        ],
        "hard": [
            "Explain Dijkstra's algorithm and its time complexity.",
            "How would you detect a cycle in a directed graph?",
            "Describe the segment tree data structure and its use cases.",
        ],
    },
    "Cloud & DevOps": {
        "easy": [
            "What is Docker and what problem does it solve?",
            "Explain the difference between vertical and horizontal scaling.",
            "What is CI/CD?",
        ],
        "medium": [
            "What is Kubernetes and why is it used?",
            "Explain the CAP theorem.",
            "How does a load balancer work?",
        ],
        "hard": [
            "Design a highly available, fault-tolerant AWS architecture for a web app.",
            "Explain the difference between blue-green and canary deployments.",
            "How would you design a multi-region active-active database setup?",
        ],
    },
    "General": {
        "easy": [
            "Tell me about yourself and your background.",
            "What are your main technical strengths?",
            "Describe a project you are proud of.",
        ],
        "medium": [
            "How do you approach debugging a complex problem?",
            "Tell me about a time you had to learn a new technology quickly.",
            "How do you ensure code quality in a team environment?",
        ],
        "hard": [
            "Describe the most technically challenging project you have worked on.",
            "How would you design a URL shortener like bit.ly?",
            "Walk me through how you would scale a system from 1k to 1M users.",
        ],
    },
}


# ─────────────────────────────────────────────
# QuestionGenerator
# ─────────────────────────────────────────────
class QuestionGenerator:
    """
    Generates contextual interview questions and follow-ups.

    Usage:
        gen = QuestionGenerator()
        questions = gen.generate(skills=["Python","ML"], difficulty="medium", count=5)
        followup  = gen.generate_followup(original_question, user_answer)
    """

    # ── GPT-4 Generation ─────────────────────
    def _gpt_generate(
        self,
        skills: List[str],
        difficulty: str,
        count: int
    ) -> List[str]:
        skills_str = ", ".join(skills)
        prompt = f"""
You are a senior technical interviewer at a top tech company.

Generate exactly {count} interview questions for a candidate with the following skills:
Skills: {skills_str}
Difficulty: {difficulty}

Rules:
- Questions must directly test the listed skills
- Mix conceptual, practical, and problem-solving questions
- Match the difficulty level: easy=basic concepts, medium=applied knowledge, hard=design/deep dive
- No multi-part questions — one clear question per entry
- Return ONLY a JSON array of strings. No numbering, no explanation.

Example output:
["Question 1?", "Question 2?", "Question 3?"]
"""
        try:
            resp = openai_client.chat.completions.create(
                model="gpt-4",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=800,
                temperature=0.7
            )
            raw = resp.choices[0].message.content.strip()
            raw = re.sub(r"```json|```", "", raw).strip()
            questions = json.loads(raw)
            return questions[:count]
        except Exception as e:
            print(f"[QuestionGenerator] GPT generation failed: {e}")
            return []

    # ── Static Fallback Generation ───────────
    def _static_generate(
        self,
        skills: List[str],
        difficulty: str,
        count: int
    ) -> List[str]:
        """
        Pick questions from the static bank.
        Prioritise skills that appear in the bank; fall back to General.
        """
        pool: List[str] = []

        # Collect questions for matched skills
        for skill in skills:
            # Case-insensitive key lookup
            for key in STATIC_QUESTIONS:
                if skill.lower() in key.lower() or key.lower() in skill.lower():
                    skill_qs = STATIC_QUESTIONS[key].get(difficulty, [])
                    pool.extend(skill_qs)

        # Always add a few general questions
        pool.extend(STATIC_QUESTIONS["General"].get(difficulty, []))

        # Deduplicate
        seen = set()
        unique = []
        for q in pool:
            if q not in seen:
                seen.add(q)
                unique.append(q)

        random.shuffle(unique)
        return unique[:count] if len(unique) >= count else unique

    # ── GPT-4 Follow-up Generation ───────────
    def _gpt_followup(self, original_question: str, user_answer: str) -> str:
        prompt = f"""
You are a technical interviewer conducting a live interview.

The candidate just answered a question. Based on their answer, generate ONE sharp
follow-up question that:
- Probes deeper into a concept they mentioned
- Tests edge cases or time/space complexity if applicable
- Challenges any gaps or vague statements in their answer

Original Question: {original_question}
Candidate's Answer: {user_answer}

Return ONLY the follow-up question as a plain string. No explanation, no quotes.
"""
        try:
            resp = openai_client.chat.completions.create(
                model="gpt-4",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=200,
                temperature=0.7
            )
            return resp.choices[0].message.content.strip()
        except Exception as e:
            print(f"[QuestionGenerator] GPT follow-up failed: {e}")
            return ""

    # ── Static Follow-up Fallback ────────────
    def _static_followup(self, original_question: str, user_answer: str) -> str:
        """Rule-based follow-ups when GPT is unavailable."""
        q_lower = original_question.lower()
        a_lower = user_answer.lower()

        templates = [
            ("complexity" in q_lower or "time" in a_lower,
             "Can you elaborate on the time and space complexity of your approach?"),
            ("what is" in q_lower,
             "Could you walk me through a real-world scenario where you'd apply this?"),
            ("explain" in q_lower,
             "Can you give a concrete code example to illustrate your explanation?"),
            ("difference" in q_lower,
             "Which one would you choose in production, and why?"),
            ("design" in q_lower,
             "How would your design handle 10x the current load?"),
        ]

        for condition, followup in templates:
            if condition:
                return followup

        return "Can you elaborate further and give a concrete example?"

    # ── Public API ───────────────────────────
    def generate(
        self,
        skills: List[str],
        difficulty: str = "medium",
        count: int = 5
    ) -> List[str]:
        """
        Generate `count` interview questions for the given skills and difficulty.

        Args:
            skills:     List of candidate skill strings
            difficulty: "easy" | "medium" | "hard"
            count:      Number of questions to generate

        Returns:
            List of question strings
        """
        # Validate difficulty
        if difficulty not in ("easy", "medium", "hard"):
            difficulty = "medium"

        if OPENAI_AVAILABLE:
            questions = self._gpt_generate(skills, difficulty, count)
            if questions:
                return questions

        # Fallback to static bank
        return self._static_generate(skills, difficulty, count)

    def generate_followup(
        self,
        original_question: str,
        user_answer: str
    ) -> str:
        """
        Generate a single follow-up question based on the candidate's answer.

        Returns:
            A follow-up question string
        """
        if OPENAI_AVAILABLE:
            followup = self._gpt_followup(original_question, user_answer)
            if followup:
                return followup

        return self._static_followup(original_question, user_answer)
