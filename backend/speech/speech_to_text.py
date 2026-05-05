"""
speech/speech_to_text.py
─────────────────────────
Transcribes audio files to text using:
  Primary  → OpenAI Whisper API (cloud, fast, accurate)
  Fallback → Local whisper model (via `whisper` package)

Supported input formats: .wav, .mp3, .webm, .ogg, .m4a
"""

import os
import tempfile
from typing import Optional

# ── OpenAI Whisper API ────────────────────────
try:
    from openai import OpenAI
    _openai_client = OpenAI(api_key=os.environ.get("OPENAI_API_KEY", ""))
    OPENAI_AVAILABLE = bool(os.environ.get("OPENAI_API_KEY"))
except ImportError:
    OPENAI_AVAILABLE = False

# ── Local Whisper (fallback) ──────────────────
try:
    import whisper as local_whisper
    LOCAL_WHISPER_AVAILABLE = True
    _local_model = None   # lazy load on first use
except ImportError:
    LOCAL_WHISPER_AVAILABLE = False


class SpeechToText:
    """
    Transcribes audio to text.

    Usage:
        stt = SpeechToText()
        text = stt.transcribe("path/to/audio.wav")
    """

    def __init__(self, local_model_size: str = "base"):
        """
        Args:
            local_model_size: Whisper model size for local fallback.
                Options: tiny | base | small | medium | large
                'base' is a good balance of speed and accuracy.
        """
        self.local_model_size = local_model_size

    # ── OpenAI Whisper API ────────────────────
    def _transcribe_openai(self, audio_path: str) -> str:
        """Use OpenAI's hosted Whisper model."""
        with open(audio_path, "rb") as audio_file:
            response = _openai_client.audio.transcriptions.create(
                model="whisper-1",
                file=audio_file,
                response_format="text",
                language="en"   # force English; remove for multilingual
            )
        return response.strip()

    # ── Local Whisper ─────────────────────────
    def _transcribe_local(self, audio_path: str) -> str:
        """Use locally-installed Whisper model."""
        global _local_model
        if _local_model is None:
            print(f"[STT] Loading local Whisper '{self.local_model_size}' model…")
            _local_model = local_whisper.load_model(self.local_model_size)
            print("[STT] Whisper model loaded.")

        result = _local_model.transcribe(audio_path, language="en")
        return result["text"].strip()

    # ── Public API ────────────────────────────
    def transcribe(self, audio_path: str) -> str:
        """
        Transcribe an audio file to text.

        Args:
            audio_path: Path to the audio file

        Returns:
            Transcribed text string

        Raises:
            RuntimeError: If no transcription backend is available
        """
        if not os.path.exists(audio_path):
            raise FileNotFoundError(f"Audio file not found: {audio_path}")

        # Try OpenAI first (faster, more accurate)
        if OPENAI_AVAILABLE:
            try:
                return self._transcribe_openai(audio_path)
            except Exception as e:
                print(f"[STT] OpenAI Whisper failed: {e}. Falling back to local.")

        # Try local Whisper
        if LOCAL_WHISPER_AVAILABLE:
            try:
                return self._transcribe_local(audio_path)
            except Exception as e:
                print(f"[STT] Local Whisper failed: {e}")

        raise RuntimeError(
            "No STT backend available. Install 'openai' and set OPENAI_API_KEY, "
            "or install 'whisper' for local transcription."
        )

    def transcribe_webm(self, audio_bytes: bytes, suffix: str = ".webm") -> str:
        """
        Convenience method: accepts raw audio bytes (e.g. from browser MediaRecorder).
        Writes to a temp file, transcribes, and cleans up.
        """
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(audio_bytes)
            tmp_path = tmp.name

        try:
            return self.transcribe(tmp_path)
        finally:
            os.remove(tmp_path)
