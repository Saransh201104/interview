"""
speech/text_to_speech.py
─────────────────────────
Converts text to speech audio for the AI Avatar interviewer.

Priority chain:
  1. ElevenLabs API     → most natural, human-like voice
  2. OpenAI TTS API     → high quality, low latency
  3. Google Cloud TTS   → reliable fallback
  4. gTTS (free)        → zero-cost local fallback

Returns audio as base64-encoded bytes so the frontend can
play it directly from a data URI without a file server.
"""

import os
import base64
import tempfile
from typing import Dict, Optional

# ── ElevenLabs ────────────────────────────────
try:
    from elevenlabs import generate, set_api_key, Voice, VoiceSettings
    ELEVENLABS_AVAILABLE = bool(os.environ.get("ELEVENLABS_API_KEY"))
    if ELEVENLABS_AVAILABLE:
        set_api_key(os.environ["ELEVENLABS_API_KEY"])
except ImportError:
    ELEVENLABS_AVAILABLE = False

# ── OpenAI TTS ────────────────────────────────
try:
    from openai import OpenAI as _OpenAI
    _openai_tts = _OpenAI(api_key=os.environ.get("OPENAI_API_KEY", ""))
    OPENAI_TTS_AVAILABLE = bool(os.environ.get("OPENAI_API_KEY"))
except ImportError:
    OPENAI_TTS_AVAILABLE = False

# ── Google Cloud TTS ──────────────────────────
try:
    from google.cloud import texttospeech
    GOOGLE_TTS_AVAILABLE = bool(os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"))
except ImportError:
    GOOGLE_TTS_AVAILABLE = False

# ── gTTS (free, offline-ish) ──────────────────
try:
    from gtts import gTTS
    GTTS_AVAILABLE = True
except ImportError:
    GTTS_AVAILABLE = False


# ─────────────────────────────────────────────
# Voice Profiles
# ─────────────────────────────────────────────
ELEVENLABS_VOICES = {
    "default":     "21m00Tcm4TlvDq8ikWAM",  # Rachel — professional female
    "interviewer": "ErXwobaYiN019PkySvjV",  # Antoni — authoritative male
    "friendly":    "AZnzlk1XvdvUeBnXmlld",  # Domi — warm
}

OPENAI_TTS_VOICES = {
    "default":     "alloy",
    "interviewer": "onyx",
    "friendly":    "nova",
}


class TextToSpeech:
    """
    Converts text to speech.

    Usage:
        tts = TextToSpeech()
        result = tts.synthesize("Hello, let's begin your interview.")
        # result = { "audio": "<base64 string>", "format": "mp3" }
    """

    # ── ElevenLabs ────────────────────────────
    def _elevenlabs_synthesize(self, text: str, voice_id: str) -> bytes:
        voice_key = voice_id if voice_id in ELEVENLABS_VOICES else "default"
        el_voice_id = ELEVENLABS_VOICES[voice_key]

        audio_bytes = generate(
            text=text,
            voice=Voice(
                voice_id=el_voice_id,
                settings=VoiceSettings(
                    stability=0.5,
                    similarity_boost=0.75,
                    style=0.0,
                    use_speaker_boost=True
                )
            ),
            model="eleven_multilingual_v2"
        )
        return audio_bytes

    # ── OpenAI TTS ────────────────────────────
    def _openai_synthesize(self, text: str, voice_id: str) -> bytes:
        voice_key = voice_id if voice_id in OPENAI_TTS_VOICES else "default"
        oai_voice = OPENAI_TTS_VOICES[voice_key]

        response = _openai_tts.audio.speech.create(
            model="tts-1",
            voice=oai_voice,
            input=text,
            response_format="mp3"
        )
        return response.content

    # ── Google Cloud TTS ──────────────────────
    def _google_synthesize(self, text: str) -> bytes:
        client = texttospeech.TextToSpeechClient()
        synthesis_input = texttospeech.SynthesisInput(text=text)
        voice = texttospeech.VoiceSelectionParams(
            language_code="en-US",
            name="en-US-Neural2-D",   # professional male
            ssml_gender=texttospeech.SsmlVoiceGender.NEUTRAL
        )
        audio_config = texttospeech.AudioConfig(
            audio_encoding=texttospeech.AudioEncoding.MP3,
            speaking_rate=0.95,
            pitch=0.0
        )
        response = client.synthesize_speech(
            input=synthesis_input, voice=voice, audio_config=audio_config
        )
        return response.audio_content

    # ── gTTS (free) ───────────────────────────
    def _gtts_synthesize(self, text: str) -> bytes:
        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
            tmp_path = tmp.name

        tts_obj = gTTS(text=text, lang="en", slow=False)
        tts_obj.save(tmp_path)

        with open(tmp_path, "rb") as f:
            audio_bytes = f.read()

        os.remove(tmp_path)
        return audio_bytes

    # ── Public API ────────────────────────────
    def synthesize(self, text: str, voice_id: str = "default") -> Dict[str, str]:
        """
        Synthesize text to speech.

        Args:
            text:     Text to convert to speech
            voice_id: Voice profile — "default" | "interviewer" | "friendly"

        Returns:
            {
              "audio":  "<base64-encoded mp3 bytes>",
              "format": "mp3"
            }
        """
        if not text or not text.strip():
            raise ValueError("Text cannot be empty")

        audio_bytes: Optional[bytes] = None

        # Try backends in priority order
        if ELEVENLABS_AVAILABLE:
            try:
                audio_bytes = self._elevenlabs_synthesize(text, voice_id)
            except Exception as e:
                print(f"[TTS] ElevenLabs failed: {e}")

        if audio_bytes is None and OPENAI_TTS_AVAILABLE:
            try:
                audio_bytes = self._openai_synthesize(text, voice_id)
            except Exception as e:
                print(f"[TTS] OpenAI TTS failed: {e}")

        if audio_bytes is None and GOOGLE_TTS_AVAILABLE:
            try:
                audio_bytes = self._google_synthesize(text)
            except Exception as e:
                print(f"[TTS] Google TTS failed: {e}")

        if audio_bytes is None and GTTS_AVAILABLE:
            try:
                audio_bytes = self._gtts_synthesize(text)
            except Exception as e:
                print(f"[TTS] gTTS failed: {e}")

        if audio_bytes is None:
            raise RuntimeError(
                "No TTS backend available. Install 'elevenlabs', 'openai', "
                "'google-cloud-texttospeech', or 'gtts'."
            )

        # Encode to base64 for safe JSON transport
        audio_b64 = base64.b64encode(audio_bytes).decode("utf-8")
        return {"audio": audio_b64, "format": "mp3"}
