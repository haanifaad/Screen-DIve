"""Silent local screen recording (`record [1..15]`).

Captures frames for 1 to 15 seconds (no audio) and writes a local clip into
`~/Movies/ScreenDive` (macOS) or `~/Videos/ScreenDive` (Windows/Linux).
Uses `ffmpeg` (WebM) when available on PATH, or Pillow animated WebP/GIF as a
zero-dependency fallback.
"""

from __future__ import annotations

import io
import re
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Callable

from PIL import Image

MIN_SECONDS = 1
MAX_SECONDS = 15
DEFAULT_SECONDS = 5
_RECORD_CMD = re.compile(r"^record(?:\s+(\d{1,2}))?(?:\s+seconds?)?$", re.I)


def parse_record_command(text: str) -> int | None:
    """Parse `record` or `record <1..15>` into seconds, or None."""
    cleaned = " ".join(text.strip().rstrip(".!?").split())
    m = _RECORD_CMD.fullmatch(cleaned)
    if not m:
        return None
    if m.group(1) is None:
        return DEFAULT_SECONDS
    secs = int(m.group(1))
    return secs if MIN_SECONDS <= secs <= MAX_SECONDS else 0


def default_recordings_dir(home: Path | None = None) -> Path:
    root = home or Path.home()
    folder = "Movies" if sys.platform == "darwin" else "Videos"
    return root / folder / "ScreenDive"


@dataclass(frozen=True)
class RecordingResult:
    path: Path
    frames: int
    seconds: float
    format: str


def save_frames(
    frames: list[bytes],
    *,
    fps: int = 8,
    out_dir: Path | None = None,
    name_prefix: str = "screendive",
) -> RecordingResult:
    """Encode captured JPEG frames into a silent WebM (ffmpeg) or WebP (Pillow)."""
    if not frames:
        raise ValueError("no frames captured to record")
    dest_dir = out_dir or default_recordings_dir()
    dest_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        target = dest_dir / f"{name_prefix}-{stamp}.webm"
        proc = subprocess.run(
            [
                ffmpeg,
                "-y",
                "-f",
                "image2pipe",
                "-vcodec",
                "mjpeg",
                "-framerate",
                str(max(1, fps)),
                "-i",
                "-",
                "-an",
                "-c:v",
                "libvpx-vp9",
                "-pix_fmt",
                "yuv420p",
                str(target),
            ],
            input=b"".join(frames),
            capture_output=True,
            timeout=60,
        )
        if proc.returncode == 0 and target.exists():
            return RecordingResult(target, len(frames), round(len(frames) / max(1, fps), 2), "webm")

    images = [Image.open(io.BytesIO(raw)).convert("RGB") for raw in frames]
    target = dest_dir / f"{name_prefix}-{stamp}.webp"
    duration_ms = max(40, int(1000 / max(1, fps)))
    images[0].save(
        target,
        format="WEBP",
        save_all=True,
        append_images=images[1:],
        duration=duration_ms,
        loop=0,
    )
    return RecordingResult(target, len(frames), round(len(frames) / max(1, fps), 2), "webp")


def record_screen(
    seconds: int = DEFAULT_SECONDS,
    *,
    fps: int = 8,
    out_dir: Path | None = None,
    grab_frame: Callable[[], bytes] | None = None,
) -> RecordingResult:
    """Record silent screen frames for `seconds` (clamped 1..15)."""
    secs = max(MIN_SECONDS, min(MAX_SECONDS, int(seconds)))
    if grab_frame is None:
        import mss

        with mss.mss() as sct:
            mon = sct.monitors[1] if len(sct.monitors) > 1 else sct.monitors[0]

            def _grab() -> bytes:
                shot = sct.grab(mon)
                img = Image.frombytes("RGB", shot.size, shot.rgb)
                buf = io.BytesIO()
                img.save(buf, format="JPEG", quality=80)
                return buf.getvalue()

            return _capture_loop(_grab, secs, fps=fps, out_dir=out_dir)
    return _capture_loop(grab_frame, secs, fps=fps, out_dir=out_dir)


def _capture_loop(grab: Callable[[], bytes], secs: int, *, fps: int, out_dir: Path | None) -> RecordingResult:
    interval = 1.0 / max(1, fps)
    end = time.monotonic() + secs
    frames: list[bytes] = []
    while True:
        t0 = time.monotonic()
        frames.append(grab())
        if time.monotonic() >= end:
            break
        sleep_s = interval - (time.monotonic() - t0)
        if sleep_s > 0:
            time.sleep(min(sleep_s, max(0.0, end - time.monotonic())))
    return save_frames(frames, fps=fps, out_dir=out_dir)
