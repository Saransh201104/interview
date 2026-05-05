"""
resume_parser/test_parser.py
─────────────────────────────
Unit tests for ResumeParser.

Run:
    cd backend
    python -m pytest resume_parser/test_parser.py -v
"""

import pytest
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from resume_parser.parser import ResumeParser, _clean, _split_sections, _ngrams, _to_display


# ─────────────────────────────────────────
# Fixtures
# ─────────────────────────────────────────

@pytest.fixture
def parser():
    return ResumeParser()


ML_RESUME = """
John Smith
john.smith@example.com | +91-9876543210 | linkedin.com/in/johnsmith

SUMMARY
Senior Machine Learning Engineer with 6 years experience in deep learning
and NLP. Proficient in Python, TensorFlow, and PyTorch.

TECHNICAL SKILLS
Python, TensorFlow, PyTorch, Keras, Scikit-learn, Pandas, NumPy
SQL, PostgreSQL, MongoDB
Docker, Kubernetes, AWS EC2, S3, Lambda, Airflow

EXPERIENCE
Lead ML Engineer — Amazon (2020–2024)
  - Built transformer-based NLP pipeline, BERT fine-tuning
  - Deployed models using Docker and Kubernetes on AWS EKS

Data Scientist — InnovateTech (2018–2020)
  - Random Forest and XGBoost models for churn prediction

EDUCATION
M.Tech Computer Science — IIT Delhi (2018)
B.Tech Information Technology — NIT Trichy (2016)

CERTIFICATIONS
AWS Certified Machine Learning Specialty (2021)
"""

WEBDEV_RESUME = """
Alice Johnson
alice@dev.io | linkedin.com/in/alice

SKILLS
React, Next.js, TypeScript, Node.js, GraphQL, PostgreSQL
Tailwind CSS, Redux, Jest, Cypress, Docker

EXPERIENCE
Frontend Engineer — Startup ABC (2022–2024)
  - Built React SPA with Next.js and TypeScript
  - REST API integration and GraphQL queries

EDUCATION
B.Sc Computer Science — MIT (2022)
"""

DSA_RESUME = """
Bob Kumar
bob@competitive.io

SKILLS
C++, Python, Dynamic Programming, Binary Search, Graph algorithms
Segment Tree, Trie, Stack, Queue, Heap, Hash Map
LeetCode (2000+ rating), Competitive Programming

EXPERIENCE
Software Engineer (SDE-2) — Microsoft (2021–2024)
  - Designed algorithms for distributed systems
"""


# ─────────────────────────────────────────
# Tests: Utilities
# ─────────────────────────────────────────

class TestUtilities:
    def test_clean_whitespace(self):
        assert _clean("  hello   world  ") == "hello world"

    def test_clean_unicode(self):
        result = _clean("Caf\u00e9")
        assert "Cafe" in result or "Café" in result

    def test_ngrams_unigrams(self):
        grams = _ngrams("python machine learning", max_n=1)
        assert "python" in grams
        assert "machine" in grams

    def test_ngrams_bigrams(self):
        grams = _ngrams("machine learning nlp", max_n=2)
        assert "machine learning" in grams

    def test_ngrams_trigrams(self):
        grams = _ngrams("deep learning neural networks", max_n=3)
        assert "deep learning neural" in grams

    def test_to_display_acronym(self):
        assert _to_display("sql") == "SQL"
        assert _to_display("aws") == "AWS"
        assert _to_display("nlp") == "NLP"

    def test_to_display_title_case(self):
        assert _to_display("machine learning") == "Machine Learning"
        assert _to_display("random forest") == "Random Forest"

    def test_split_sections_detects_skills(self):
        text = "John Doe\n\nTECHNICAL SKILLS\nPython, Java\n\nEXPERIENCE\nEngineer at Google"
        sections = _split_sections(text)
        assert "skills" in sections
        assert "experience" in sections


# ─────────────────────────────────────────
# Tests: Skill Extraction
# ─────────────────────────────────────────

class TestSkillExtraction:
    def test_ml_skills_detected(self, parser):
        result = parser.parse_text(ML_RESUME)
        skills_lower = [s.lower() for s in result["skills"]]
        assert "python" in skills_lower
        assert "tensorflow" in skills_lower
        assert "pytorch" in skills_lower

    def test_web_skills_detected(self, parser):
        result = parser.parse_text(WEBDEV_RESUME)
        skills_lower = [s.lower() for s in result["skills"]]
        assert "react" in skills_lower
        assert "typescript" in skills_lower

    def test_dsa_skills_detected(self, parser):
        result = parser.parse_text(DSA_RESUME)
        skills_lower = [s.lower() for s in result["skills"]]
        assert "dynamic programming" in skills_lower or "dp" in skills_lower

    def test_no_empty_skills(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert all(len(s.strip()) > 0 for s in result["skills"])

    def test_skills_deduplicated(self, parser):
        result = parser.parse_text(ML_RESUME)
        lower_skills = [s.lower() for s in result["skills"]]
        assert len(lower_skills) == len(set(lower_skills)), "Duplicate skills found"

    def test_minimum_skills_found(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert len(result["skills"]) >= 5, "Expected at least 5 skills"


# ─────────────────────────────────────────
# Tests: Domain Detection
# ─────────────────────────────────────────

class TestDomainDetection:
    def test_ml_resume_domain(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert result["domain"] == "Machine Learning"

    def test_webdev_resume_domain(self, parser):
        result = parser.parse_text(WEBDEV_RESUME)
        assert result["domain"] == "Web Development"

    def test_dsa_resume_domain(self, parser):
        result = parser.parse_text(DSA_RESUME)
        assert result["domain"] in ("Data Structures & Algorithms", "Backend Engineering")

    def test_sub_domains_returned(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert isinstance(result["sub_domains"], list)

    def test_empty_resume_fallback_domain(self, parser):
        result = parser.parse_text("This is a resume with no technical skills.")
        assert result["domain"] == "General Software Engineering"


# ─────────────────────────────────────────
# Tests: Contact & Name
# ─────────────────────────────────────────

class TestContactExtraction:
    def test_email_extracted(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert "john.smith@example.com" in result["contact"]["email"]

    def test_phone_extracted(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert result["contact"]["phone"] != ""

    def test_linkedin_extracted(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert "linkedin.com" in result["contact"]["linkedin"]

    def test_no_contact_no_crash(self, parser):
        result = parser.parse_text("Just some text with no contact info.")
        assert result["contact"]["email"] == ""


# ─────────────────────────────────────────
# Tests: Experience
# ─────────────────────────────────────────

class TestExperienceParsing:
    def test_job_titles_found(self, parser):
        result = parser.parse_text(ML_RESUME)
        titles = [t.lower() for t in result["experience"]["titles"]]
        assert any("engineer" in t or "scientist" in t for t in titles)

    def test_seniority_senior(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert result["seniority"] in ("senior", "lead", "mid")

    def test_seniority_junior(self, parser):
        jr_text = """
        Junior Software Engineer
        Intern at Google 2024
        SKILLS: Python, React
        """
        result = parser.parse_text(jr_text)
        assert result["seniority"] in ("junior", "mid")


# ─────────────────────────────────────────
# Tests: Education
# ─────────────────────────────────────────

class TestEducationParsing:
    def test_degrees_found(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert len(result["education"]["degrees"]) > 0

    def test_graduation_year(self, parser):
        result = parser.parse_text(ML_RESUME)
        year = result["education"]["year"]
        assert year is None or (1990 <= year <= 2025)


# ─────────────────────────────────────────
# Tests: Skill Confidence Scores
# ─────────────────────────────────────────

class TestSkillScores:
    def test_scores_in_range(self, parser):
        result = parser.parse_text(ML_RESUME)
        for skill, score in result["skill_scores"].items():
            assert 1 <= score <= 10, f"Score {score} for '{skill}' out of range"

    def test_repeated_skill_higher_score(self, parser):
        text = """
        TECHNICAL SKILLS
        Python
        EXPERIENCE
        Built Python scripts. Used Python daily.
        Python developer with 5 years Python experience.
        """
        result = parser.parse_text(text)
        scores = result["skill_scores"]
        if "Python" in scores:
            assert scores["Python"] >= 5


# ─────────────────────────────────────────
# Tests: Output Schema
# ─────────────────────────────────────────

class TestOutputSchema:
    REQUIRED_KEYS = [
        "skills", "domain", "sub_domains", "experience",
        "education", "certifications", "seniority",
        "candidate_name", "contact", "skill_scores",
        "domain_breakdown", "raw_text_preview",
    ]

    def test_all_keys_present(self, parser):
        result = parser.parse_text(ML_RESUME)
        for key in self.REQUIRED_KEYS:
            assert key in result, f"Missing key: {key}"

    def test_skills_is_list(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert isinstance(result["skills"], list)

    def test_skill_scores_is_dict(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert isinstance(result["skill_scores"], dict)

    def test_sub_domains_is_list(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert isinstance(result["sub_domains"], list)

    def test_certifications_is_list(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert isinstance(result["certifications"], list)

    def test_preview_truncated(self, parser):
        result = parser.parse_text(ML_RESUME)
        assert len(result["raw_text_preview"]) <= 600
