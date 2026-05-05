"""
resume_parser/parser.py
───────────────────────
Parses PDF and DOCX resumes, extracts skills using NLP + keyword
matching, and identifies the candidate's primary domain.

Pipeline
────────
  1. Load raw text from PDF (pdfplumber) or DOCX (python-docx)
  2. Clean & tokenize with spaCy
  3. Match tokens against a curated skills vocabulary
  4. Score domains by skill overlap → pick the top domain
  5. Use GPT-4 (optional) for a deeper skill extraction pass
"""

import os
import re
import json
from typing import Dict, List, Tuple, Optional

# PDF / DOCX readers
try:
    import pdfplumber
    PDF_AVAILABLE = True
except ImportError:
    PDF_AVAILABLE = False

try:
    from docx import Document as DocxDocument
    DOCX_AVAILABLE = True
except ImportError:
    DOCX_AVAILABLE = False

# spaCy for NLP (optional but recommended)
try:
    import spacy
    nlp = spacy.load("en_core_web_sm")
    SPACY_AVAILABLE = True
except Exception:
    SPACY_AVAILABLE = False

# OpenAI for enhanced extraction (optional)
try:
    from openai import OpenAI
    openai_client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY", ""))
    OPENAI_AVAILABLE = bool(os.environ.get("OPENAI_API_KEY"))
except ImportError:
    OPENAI_AVAILABLE = False


# ─────────────────────────────────────────────
# Skill Vocabulary  (extend as needed)
# ─────────────────────────────────────────────
SKILL_DOMAINS: Dict[str, List[str]] = {
    "Data Structures & Algorithms": [
        "arrays", "linked lists", "trees", "graphs", "dynamic programming",
        "sorting", "searching", "hash maps", "queues", "stacks", "heaps",
        "recursion", "big-o", "complexity analysis", "leetcode"
    ],
    "Machine Learning": [
        "machine learning", "deep learning", "neural networks", "tensorflow",
        "pytorch", "keras", "scikit-learn", "regression", "classification",
        "clustering", "nlp", "computer vision", "transformers", "bert",
        "random forest", "gradient boosting", "xgboost", "pandas", "numpy",
        "feature engineering", "model evaluation", "overfitting", "bias"
    ],
    "Web Development": [
        "react", "vue", "angular", "next.js", "html", "css", "javascript",
        "typescript", "node.js", "express", "rest api", "graphql", "webpack",
        "tailwind", "bootstrap", "jquery", "redux", "testing", "jest",
        "web performance", "seo", "accessibility"
    ],
    "Backend Engineering": [
        "python", "java", "golang", "c++", "rust", "fastapi", "django",
        "flask", "spring", "microservices", "rabbitmq", "kafka", "redis",
        "postgresql", "mysql", "mongodb", "orm", "sql", "nosql",
        "authentication", "jwt", "oauth", "rest", "grpc"
    ],
    "Cloud & DevOps": [
        "aws", "gcp", "azure", "docker", "kubernetes", "terraform",
        "ci/cd", "github actions", "jenkins", "linux", "bash", "ansible",
        "prometheus", "grafana", "cloudformation", "s3", "lambda", "ec2",
        "load balancing", "auto scaling", "devops", "sre"
    ],
    "Data Engineering": [
        "spark", "hadoop", "airflow", "dbt", "bigquery", "snowflake",
        "redshift", "etl", "data pipeline", "data warehouse", "kafka",
        "flink", "databricks", "data lake", "parquet", "avro"
    ],
    "Cybersecurity": [
        "penetration testing", "ethical hacking", "firewalls", "encryption",
        "ssl/tls", "owasp", "vulnerability assessment", "siem", "splunk",
        "ids/ips", "network security", "zero trust", "soc", "incident response"
    ],
}

# Flat reverse lookup:  skill_keyword → domain_name
SKILL_LOOKUP: Dict[str, str] = {}
ALL_SKILLS:   List[str]       = []
for domain, skills in SKILL_DOMAINS.items():
    for s in skills:
        SKILL_LOOKUP[s.lower()] = domain
        ALL_SKILLS.append(s.lower())


# ─────────────────────────────────────────────
# ResumeParser
# ─────────────────────────────────────────────
class ResumeParser:
    """
    Main resume parsing class.

    Usage:
        parser = ResumeParser()
        result = parser.parse("path/to/resume.pdf")
        # { "skills": [...], "domain": "Machine Learning", "raw_text": "..." }
    """

    # ── Text Extraction ──────────────────────
    def _extract_text_pdf(self, path: str) -> str:
        if not PDF_AVAILABLE:
            raise RuntimeError("pdfplumber not installed. Run: pip install pdfplumber")
        text_parts = []
        with pdfplumber.open(path) as pdf:
            for page in pdf.pages:
                t = page.extract_text()
                if t:
                    text_parts.append(t)
        return "\n".join(text_parts)

    def _extract_text_docx(self, path: str) -> str:
        if not DOCX_AVAILABLE:
            raise RuntimeError("python-docx not installed. Run: pip install python-docx")
        doc = DocxDocument(path)
        return "\n".join(p.text for p in doc.paragraphs if p.text.strip())

    def extract_text(self, file_path: str) -> str:
        """Dispatch to the correct extractor based on file extension."""
        ext = os.path.splitext(file_path)[1].lower()
        if ext == ".pdf":
            return self._extract_text_pdf(file_path)
        elif ext in (".docx", ".doc"):
            return self._extract_text_docx(file_path)
        else:
            raise ValueError(f"Unsupported file type: {ext}")

    # ── Keyword-based Extraction ─────────────
    def _keyword_extract(self, text: str) -> List[str]:
        """
        Simple but effective: tokenise text and match against the
        skills vocabulary (bigrams + trigrams included).
        """
        text_lower = text.lower()

        # Build ngrams (1, 2, 3 words) for phrase matching
        tokens = re.findall(r"[a-z0-9+#./\-]+", text_lower)
        ngrams = set()
        ngrams.update(tokens)
        for i in range(len(tokens) - 1):
            ngrams.add(f"{tokens[i]} {tokens[i+1]}")
        for i in range(len(tokens) - 2):
            ngrams.add(f"{tokens[i]} {tokens[i+1]} {tokens[i+2]}")

        found = []
        for skill in ALL_SKILLS:
            if skill in ngrams or skill in text_lower:
                # Normalise to title case for display
                found.append(skill.title())

        # Deduplicate preserving order
        seen = set()
        unique = []
        for s in found:
            if s.lower() not in seen:
                seen.add(s.lower())
                unique.append(s)
        return unique

    # ── spaCy NER Enhancement ────────────────
    def _spacy_extract(self, text: str) -> List[str]:
        """
        Use spaCy NER + noun chunks to find technology entities
        not covered by the keyword list.
        """
        if not SPACY_AVAILABLE:
            return []
        doc = nlp(text[:100_000])  # spaCy has a token limit
        extras = set()
        for chunk in doc.noun_chunks:
            w = chunk.text.strip().lower()
            if 2 < len(w) < 30 and w in SKILL_LOOKUP:
                extras.add(chunk.text.strip().title())
        return list(extras)

    # ── GPT-4 Deep Extraction (optional) ────
    def _gpt_extract(self, text: str) -> List[str]:
        """
        Ask GPT-4 to extract skills from raw text.
        Falls back gracefully if OpenAI key is missing.
        """
        if not OPENAI_AVAILABLE:
            return []
        prompt = f"""
Extract all technical skills, tools, frameworks, programming languages,
and domain knowledge from the following resume text.
Return ONLY a JSON array of strings. No explanation.

Resume:
\"\"\"
{text[:4000]}
\"\"\"

Example output: ["Python", "Machine Learning", "AWS", "React"]
"""
        try:
            resp = openai_client.chat.completions.create(
                model="gpt-4",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=400,
                temperature=0.2
            )
            raw = resp.choices[0].message.content.strip()
            # Strip markdown fences if present
            raw = re.sub(r"```json|```", "", raw).strip()
            return json.loads(raw)
        except Exception as e:
            print(f"[ResumeParser] GPT extraction failed: {e}")
            return []

    # ── Domain Scoring ───────────────────────
    def _identify_domain(self, skills: List[str]) -> str:
        """
        Count how many detected skills belong to each domain.
        Return the domain with the highest count.
        """
        domain_scores: Dict[str, int] = {d: 0 for d in SKILL_DOMAINS}
        for skill in skills:
            domain = SKILL_LOOKUP.get(skill.lower())
            if domain:
                domain_scores[domain] += 1

        best_domain = max(domain_scores, key=domain_scores.get)
        # If no skills matched any domain, default to General
        if domain_scores[best_domain] == 0:
            return "General Software Engineering"
        return best_domain

    # ── Public API ───────────────────────────
    def parse(self, file_path: str) -> Dict:
        """
        Full pipeline: extract text → find skills → identify domain.

        Returns:
            {
              "skills":   ["Python", "TensorFlow", ...],
              "domain":   "Machine Learning",
              "raw_text": "John Doe\nSoftware Engineer ..."
            }
        """
        # 1. Extract raw text
        raw_text = self.extract_text(file_path)

        # 2. Keyword + spaCy extraction
        skills_kw     = self._keyword_extract(raw_text)
        skills_spacy  = self._spacy_extract(raw_text)

        # 3. Optional GPT pass for extras
        skills_gpt = self._gpt_extract(raw_text)

        # 4. Merge and deduplicate
        all_found = skills_kw + skills_spacy + skills_gpt
        seen = set()
        merged = []
        for s in all_found:
            if s.lower() not in seen:
                seen.add(s.lower())
                merged.append(s)

        # 5. Identify primary domain
        domain = self._identify_domain(merged)

        return {
            "skills":   merged,
            "domain":   domain,
            "raw_text": raw_text[:500]  # preview only — don't send full text to client
        }
