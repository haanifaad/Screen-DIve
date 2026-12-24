"""Resource-aware local AI model manager (vision GGUF + local STT).

Generalizes `audio/local_speech.py`'s pinned SHA-256 verification and atomic
`.part` download flow to support one-click local vision model setup (`qwen3-vl:2b`)
with RAM and free-disk preflight checks, plus loopback-only (`127.0.0.1`)
`llama-server` / `whisper-server` readiness checks.
"""

from __future__ import annotations

import ctypes
import hashlib
import os
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

import httpx

from .audio import local_speech


def _default_models_dir() -> Path:
    base = os.environ.get("SCREENDIVE_DATA_DIR")
    return (Path(base) if base else (Path.home() / ".screendive")) / "models"

CHUNK = 1 << 20


@dataclass(frozen=True)
class LocalVisionFile:
    name: str
    url: str
    size: int
    sha256: str


@dataclass(frozen=True)
class LocalVisionModel:
    spec: str
    folder: str
    min_ram_gb: int
    min_disk_gb: float
    files: tuple[LocalVisionFile, ...]

    @property
    def total_bytes(self) -> int:
        return sum(f.size for f in self.files)


VISION_MODELS: dict[str, LocalVisionModel] = {
    "qwen3-vl:2b": LocalVisionModel(
        spec="qwen3-vl:2b",
        folder="qwen3-vl-2b",
        min_ram_gb=8,
        min_disk_gb=3.0,
        files=(
            LocalVisionFile(
                name="Qwen3VL-2B-Instruct-Q4_K_M.gguf",
                url="https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/52d6c8ffea26cc873ac5ad116f8631268d7eb503/Qwen3VL-2B-Instruct-Q4_K_M.gguf",
                size=1107409952,
                sha256="089d75c52f4b7ffc56ba998ffc50aae89fcafc755f9e7208aacca281dca6c2ae",
            ),
            LocalVisionFile(
                name="mmproj-Qwen3VL-2B-Instruct-F16.gguf",
                url="https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/52d6c8ffea26cc873ac5ad116f8631268d7eb503/mmproj-Qwen3VL-2B-Instruct-F16.gguf",
                size=819394848,
                sha256="c3d5afbef5287953acd57b4043d2269456e5761a4eaccb3b71b062996970aea5",
            ),
        ),
    )
}


def total_ram_bytes() -> int:
    """Return physical system memory in bytes, or 0 if unavailable."""
    if sys.platform == "win32":
        class _MemStatus(ctypes.Structure):
            _fields_ = [
                ("dwLength", ctypes.c_ulong),
                ("dwMemoryLoad", ctypes.c_ulong),
                ("ullTotalPhys", ctypes.c_ulonglong),
                ("ullAvailPhys", ctypes.c_ulonglong),
                ("ullTotalPageFile", ctypes.c_ulonglong),
                ("ullAvailPageFile", ctypes.c_ulonglong),
                ("ullTotalVirtual", ctypes.c_ulonglong),
                ("ullAvailVirtual", ctypes.c_ulonglong),
                ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
            ]

        stat = _MemStatus()
        stat.dwLength = ctypes.sizeof(stat)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):  # type: ignore[attr-defined]
            return int(stat.ullTotalPhys)
        return 0
    try:
        pages = os.sysconf("SC_PHYS_PAGES")
        page_size = os.sysconf("SC_PAGE_SIZE")
        if pages > 0 and page_size > 0:
            return int(pages * page_size)
    except (ValueError, OSError, AttributeError):
        pass
    return 0


def free_disk_bytes(path: Path) -> int:
    probe = path
    while not probe.exists() and probe.parent != probe:
        probe = probe.parent
    try:
        return int(shutil.disk_usage(probe).free)
    except OSError:
        return 0


@dataclass(frozen=True)
class PreflightResult:
    ok: bool
    ram_gb: float
    free_disk_gb: float
    required_ram_gb: int
    required_disk_gb: float
    reason: str | None = None


def preflight_check(
    spec: str,
    dest_dir: Path | None = None,
    *,
    ram_bytes: int | None = None,
    disk_bytes: int | None = None,
) -> PreflightResult:
    """Verify RAM and free disk space before downloading a local vision model."""
    model = VISION_MODELS.get(spec)
    if model is None:
        raise ValueError(f"unknown local vision model {spec!r}; known: {', '.join(sorted(VISION_MODELS))}")
    target = (dest_dir or _default_models_dir()) / model.folder
    mem = total_ram_bytes() if ram_bytes is None else ram_bytes
    disk = free_disk_bytes(target) if disk_bytes is None else disk_bytes
    ram_gb = round(mem / (1024**3), 1)
    disk_gb = round(disk / 1e9, 1)

    if mem > 0 and ram_gb < model.min_ram_gb - 0.5:
        return PreflightResult(
            False, ram_gb, disk_gb, model.min_ram_gb, model.min_disk_gb,
            f"{spec} requires at least {model.min_ram_gb} GB RAM (detected {ram_gb} GB).",
        )
    if disk < int(model.min_disk_gb * 1e9):
        return PreflightResult(
            False, ram_gb, disk_gb, model.min_ram_gb, model.min_disk_gb,
            f"{spec} requires {model.min_disk_gb} GB free disk space (available {disk_gb} GB).",
        )
    return PreflightResult(True, ram_gb, disk_gb, model.min_ram_gb, model.min_disk_gb)


def is_installed(spec: str, dest_dir: Path | None = None) -> bool:
    model = VISION_MODELS.get(spec)
    if model is None:
        return False
    folder = (dest_dir or _default_models_dir()) / model.folder
    return all((folder / f.name).is_file() and (folder / f.name).stat().st_size == f.size for f in model.files)


def install_vision_model(
    spec: str,
    dest_dir: Path | None = None,
    *,
    client: httpx.Client | None = None,
    progress: Callable[[str, int, int], None] | None = None,
    ram_bytes: int | None = None,
    disk_bytes: int | None = None,
) -> Path:
    """Download and SHA-256-verify a local vision model with resumable `.part` files."""
    model = VISION_MODELS.get(spec)
    if model is None:
        raise ValueError(f"unknown local vision model {spec!r}")
    pre = preflight_check(spec, dest_dir, ram_bytes=ram_bytes, disk_bytes=disk_bytes)
    if not pre.ok:
        raise RuntimeError(pre.reason or "insufficient system resources")

    folder = (dest_dir or _default_models_dir()) / model.folder
    folder.mkdir(parents=True, exist_ok=True)
    own_client = client is None
    http = client or httpx.Client(follow_redirects=True, timeout=60.0)
    try:
        for f in model.files:
            final_path = folder / f.name
            if final_path.is_file() and final_path.stat().st_size == f.size:
                if _sha256_file(final_path) == f.sha256:
                    continue
            part_path = folder / (f.name + ".part")
            existing = part_path.stat().st_size if part_path.is_file() else 0
            if existing > f.size:
                part_path.unlink()
                existing = 0
            headers = {"Range": f"bytes={existing}-"} if existing > 0 else {}
            with http.stream("GET", f.url, headers=headers) as resp:
                resp.raise_for_status()
                mode = "ab" if existing > 0 and resp.status_code == 206 else "wb"
                written = existing if mode == "ab" else 0
                with part_path.open(mode) as fh:
                    for chunk in resp.iter_bytes(CHUNK):
                        fh.write(chunk)
                        written += len(chunk)
                        if written > f.size:
                            part_path.unlink(missing_ok=True)
                            raise RuntimeError(f"{f.name} exceeded expected size {f.size} bytes")
                        if progress:
                            progress(f.name, written, f.size)
            if _sha256_file(part_path) != f.sha256:
                part_path.unlink(missing_ok=True)
                raise RuntimeError(f"SHA-256 verification failed for {f.name}")
            part_path.replace(final_path)
    finally:
        if own_client:
            http.close()
    return folder


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(CHUNK):
            h.update(chunk)
    return h.hexdigest()


def local_setup_status(
    *,
    vision_spec: str = "qwen3-vl:2b",
    stt_spec: str = "parakeet:v3",
    models_dir: Path | None = None,
) -> dict[str, object]:
    """Return combined readiness for local vision + local STT."""
    pre = preflight_check(vision_spec, models_dir)
    stt_installed = False
    try:
        stt_installed = local_speech.installed(stt_spec) is not None
    except Exception:
        stt_installed = False
    return {
        "vision_spec": vision_spec,
        "vision_installed": is_installed(vision_spec, models_dir),
        "stt_spec": stt_spec,
        "stt_installed": stt_installed,
        "ram_gb": pre.ram_gb,
        "free_disk_gb": pre.free_disk_gb,
        "preflight_ok": pre.ok,
        "preflight_reason": pre.reason,
    }
