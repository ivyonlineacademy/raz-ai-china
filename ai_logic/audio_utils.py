"""
audio_utils.py
──────────────────────────────────────────────────────────────────
Converts any audio the frontend sends into the exact format
Azure Pronunciation Assessment expects: 16kHz, mono, 16-bit PCM WAV.

Why this is needed:
  - Browser MediaRecorder API outputs WebM/Opus or OGG
  - iOS outputs M4A/AAC
  - Android outputs 3GP or AMR
  - None of these work with Azure directly

Install:
    pip install aiofiles
    brew install ffmpeg      # macOS
    apt install ffmpeg       # Ubuntu/Debian

"""

import asyncio
import os
import subprocess
import tempfile
import uuid
from pathlib import Path


# ── Config ────────────────────────────────────────────────────────────────────

TEMP_DIR = Path(tempfile.gettempdir()) / "pronunciation_audio"
TEMP_DIR.mkdir(exist_ok=True)

# Azure requires exactly these settings — do not change
AZURE_SAMPLE_RATE = "16000"   # 16kHz
AZURE_CHANNELS    = "1"       # Mono
AZURE_FORMAT      = "s16"     # 16-bit PCM


# ── Main Conversion Function ──────────────────────────────────────────────────

async def convert_to_azure_wav(input_bytes: bytes, original_filename: str = "audio") -> Path:
    """
    Takes raw audio bytes from the frontend and converts to Azure-compatible WAV.

    Args:
        input_bytes:       Raw bytes of the uploaded audio file.
        original_filename: Original filename — used to infer the input format for ffmpeg.

    Returns:
        Path to the converted WAV file in the temp directory.
        YOU are responsible for deleting this file after use (call cleanup_temp_file).

    Raises:
        RuntimeError: If ffmpeg is not installed or conversion fails.
        ValueError:   If the audio file is empty or too short.
    """

    # ── Validate input ────────────────────────────────────────────────────────
    if not input_bytes:
        raise ValueError("Audio file is empty.")
    if len(input_bytes) < 1000:
        raise ValueError(
            f"Audio file is too small ({len(input_bytes)} bytes). "
            "The child may not have spoken, or the recording cut off too early."
        )

    # ── Write raw bytes to a temp input file ─────────────────────────────────
    # We keep the original extension so ffmpeg can detect the format correctly
    suffix    = Path(original_filename).suffix or ".audio"
    unique_id = uuid.uuid4().hex[:8]
    input_path  = TEMP_DIR / f"input_{unique_id}{suffix}"
    output_path = TEMP_DIR / f"converted_{unique_id}.wav"

    input_path.write_bytes(input_bytes)

    try:
        # ── Run ffmpeg conversion ─────────────────────────────────────────────
        # -y           : overwrite output without asking
        # -i           : input file
        # -ar 16000    : resample to 16kHz
        # -ac 1        : convert to mono
        # -sample_fmt  : 16-bit PCM
        # -vn          : strip video tracks (some containers have them)
        cmd = [
            "ffmpeg",
            "-y",
            "-i",        str(input_path),
            "-ar",       AZURE_SAMPLE_RATE,
            "-ac",       AZURE_CHANNELS,
            "-sample_fmt", AZURE_FORMAT,
            "-vn",
            str(output_path),
        ]

        proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        _, stderr = await proc.communicate()

        if proc.returncode != 0:
            error_msg = stderr.decode("utf-8", errors="replace")

            # Give a helpful error if ffmpeg isn't installed
            if "not found" in error_msg.lower() or proc.returncode == 127:
                raise RuntimeError(
                    "ffmpeg is not installed. "
                    "Install with: brew install ffmpeg (Mac) or apt install ffmpeg (Linux)"
                )

            raise RuntimeError(f"ffmpeg conversion failed:\n{error_msg}")

        # ── Validate output ───────────────────────────────────────────────────
        if not output_path.exists() or output_path.stat().st_size < 100:
            raise RuntimeError("ffmpeg ran but produced an empty output file.")

        return output_path

    finally:
        # Always clean up the input temp file — output is caller's responsibility
        if input_path.exists():
            input_path.unlink()


def cleanup_temp_file(path: Path) -> None:
    """Delete a temp file after Azure has processed it."""
    try:
        if path and Path(path).exists():
            Path(path).unlink()
    except Exception:
        pass  # Non-critical — OS will clean up /tmp eventually anyway


# ── Audio Validation ──────────────────────────────────────────────────────────

async def validate_audio_duration(wav_path: Path) -> float:
    """
    Returns the duration of a WAV file in seconds using ffprobe.
    Raises ValueError if the audio is too short to be a real attempt.

    Minimum duration: 0.3s (below this it's likely a tap/noise, not speech)
    Maximum duration: 10s  (above this something went wrong with recording)
    """
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(wav_path),
    ]

    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, _ = await proc.communicate()

    try:
        duration = float(stdout.decode().strip())
    except ValueError:
        return 0.0

    if duration < 0.3:
        raise ValueError(
            f"Audio too short ({duration:.1f}s). "
            "Make sure the child holds the mic button while speaking."
        )
    if duration > 10.0:
        raise ValueError(
            f"Audio too long ({duration:.1f}s). "
            "Recording should be a single word, not a long sentence."
        )

    return duration


# ── Quick Test ────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python audio_utils.py <audio_file>")
        sys.exit(1)

    input_file = Path(sys.argv[1])
    raw_bytes  = input_file.read_bytes()

    async def test():
        print(f"Input:  {input_file} ({len(raw_bytes):,} bytes)")
        wav = await convert_to_azure_wav(raw_bytes, input_file.name)
        dur = await validate_audio_duration(wav)
        print(f"Output: {wav} ({wav.stat().st_size:,} bytes, {dur:.2f}s)")
        print("✅ Conversion successful — Azure-ready WAV")
        cleanup_temp_file(wav)

    asyncio.run(test())