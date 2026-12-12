from pathlib import Path
from functools import lru_cache
from threading import Lock
import os
import whisper
import numpy as np

AUDIO_EXTENSIONS = {
    ".mp3",
    ".wav",
    ".m4a",
    ".aac",
    ".flac",
    ".ogg",
    ".wma",
    ".mp4",
    ".mpeg",
    ".mpga",
    ".webm",
    ".amr",
}


def _decode_audio(path: Path, max_seconds=None) -> np.ndarray:
    """Decode the first audio track into 16 kHz mono samples for Whisper."""
    import av

    resampler = av.AudioResampler(format="flt", layout="mono", rate=whisper.audio.SAMPLE_RATE)
    chunks = []
    samples = 0
    with av.open(str(path), options={"protocol_whitelist": "file"}) as container:
        if not container.streams.audio:
            raise ValueError("The file contains no audio track.")
        for frame in container.decode(audio=0):
            for output in resampler.resample(frame):
                samples += output.samples
                if max_seconds and samples > max_seconds * whisper.audio.SAMPLE_RATE:
                    raise ValueError("Audio duration exceeded")
                chunks.append(output.to_ndarray().ravel())
        for output in resampler.resample(None):
            chunks.append(output.to_ndarray().ravel())
    if not chunks:
        raise ValueError("The audio track is empty.")
    return np.concatenate(chunks)


_inference_lock = Lock()


@lru_cache(maxsize=1)
def _speech_model(name):
    if name not in {"tiny", "base", "small"}:
        raise ValueError("Choose a supported multilingual Whisper model.")
    return whisper.load_model(name)


def transcribe_audio(
    audio_path=None, language_choice=None, model=None, *, save_transcript=False, max_seconds=None
):
    if audio_path is None:
        audio_path = input("Enter audio file path: ")
    path = Path(str(audio_path).strip().strip('"'))
    if not path.is_file() or path.suffix.lower() not in AUDIO_EXTENSIONS:
        print("Please provide an existing supported audio file.")
        return None
    if language_choice is None:
        print("\nChoose audio language:\n1. Hindi song / Hindi speech\n2. English\n3. Auto-detect")
        language_choice = input("Enter choice (1/2/3): ").strip()
    languages = {"1": "hi", "2": "en", "3": None}
    if language_choice not in languages:
        print("Invalid language choice.")
        return None
    try:
        samples = _decode_audio(path, max_seconds)
        kwargs = {
            "task": "transcribe",
            "fp16": False,
            "verbose": False,
            "condition_on_previous_text": False,
        }
        language = languages[language_choice]
        if language:
            kwargs["language"] = language
        if language == "hi":
            kwargs["initial_prompt"] = (
                "यह एक हिंदी गीत या हिंदी भाषण है। गीत के बोल हिंदी या अंग्रेज़ी में हो सकते हैं।"
            )
        print("Transcribing audio... please wait.")
        with _inference_lock:
            if model is None:
                model = _speech_model(os.getenv("WHISPER_MODEL", "base"))
            result = model.transcribe(samples, **kwargs)
        text = result.get("text", "").strip()
        if not text:
            print("No speech or lyrics could be recognized.")
            return None
        if not save_transcript:
            return text
        out = path.with_name(path.stem + "_lyrics.txt")
        with out.open("w", encoding="utf-8") as f:
            f.write("--- TRANSCRIPTION ---\n" + text + "\n\n--- TIMESTAMPS ---\n")
            for seg in result.get("segments", []):
                f.write(f"[{seg['start']:.2f}s - {seg['end']:.2f}s] {seg['text'].strip()}\n")
        print("Transcription saved to:", out)
        return text
    except Exception as error:
        print(f"Audio transcription failed ({type(error).__name__}).")
        return None


if __name__ == "__main__":
    transcribe_audio()
