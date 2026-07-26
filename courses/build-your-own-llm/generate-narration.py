#!/usr/bin/env python3
"""Generate timestamped, scene-sized narration for the LLM course.

Run with:
  uv run --with edge-tts python generate-narration.py

The checked-in video projects remain provider-neutral. This producer uses a
soft female neural fallback when ElevenLabs credentials are unavailable and
records the exact provider and voice in each audio manifest.
"""

from __future__ import annotations

import asyncio
import argparse
import hashlib
import json
import os
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import edge_tts


ROOT = Path(__file__).resolve().parent
VOICE = os.environ.get("HTML_VIDEO_EDGE_VOICE", "en-US-AvaNeural")
RATE = os.environ.get("HTML_VIDEO_EDGE_RATE", "-8%")
PITCH = os.environ.get("HTML_VIDEO_EDGE_PITCH", "-2Hz")
VOLUME = os.environ.get("HTML_VIDEO_EDGE_VOLUME", "-4%")
PRE_ROLL_MS = 250
POST_ROLL_MS = 700
SCENE_GAP_MS = 360
TOKEN_RE = re.compile(r"[^\W_]+(?:['’][^\W_]+)*", re.UNICODE)


def tokens(value: str) -> list[str]:
    return TOKEN_RE.findall(value)


def normalized(value: str) -> str:
    return value.replace("’", "'").lower()


def run(command: list[str]) -> str:
    result = subprocess.run(command, check=True, capture_output=True, text=True)
    return result.stdout.strip()


def duration_ms(path: Path) -> int:
    value = run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            str(path),
        ]
    )
    return round(float(value) * 1000)


async def synthesize_segment(text: str, output_path: Path) -> list[dict[str, Any]]:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    communicate = edge_tts.Communicate(
        text=text,
        voice=VOICE,
        rate=RATE,
        pitch=PITCH,
        volume=VOLUME,
        boundary="WordBoundary",
    )
    word_events: list[dict[str, Any]] = []
    with output_path.open("wb") as audio_file:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_file.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                event_tokens = tokens(str(chunk["text"]))
                if not event_tokens:
                    continue
                start_ms = round(int(chunk["offset"]) / 10_000)
                event_duration_ms = max(1, round(int(chunk["duration"]) / 10_000))
                for index, token in enumerate(event_tokens):
                    token_start = start_ms + round(event_duration_ms * index / len(event_tokens))
                    token_end = start_ms + round(event_duration_ms * (index + 1) / len(event_tokens))
                    word_events.append(
                        {
                            "text": token,
                            "startMs": token_start,
                            "endMs": max(token_start + 1, token_end),
                        }
                    )

    expected = [normalized(token) for token in tokens(text)]
    actual = [normalized(word["text"]) for word in word_events]
    if actual != expected:
        mismatch = next(
            (
                index
                for index in range(max(len(expected), len(actual)))
                if (expected[index] if index < len(expected) else None)
                != (actual[index] if index < len(actual) else None)
            ),
            0,
        )
        raise RuntimeError(
            f"Voice timing mismatch at word {mismatch + 1}: "
            f"expected {expected[mismatch] if mismatch < len(expected) else '<end>'!r}, "
            f"received {actual[mismatch] if mismatch < len(actual) else '<end>'!r}"
        )
    return word_events


def build_master(segment_paths: list[Path], output_path: Path) -> None:
    inputs: list[str] = []
    filters: list[str] = []
    concat_inputs: list[str] = []
    for index, segment_path in enumerate(segment_paths):
        inputs.extend(["-i", str(segment_path)])
        filters.append(
            f"[{index}:a]aresample=48000,"
            "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            "afade=t=in:st=0:d=0.008,areverse,afade=t=in:st=0:d=0.008,"
            f"areverse[segment{index}]"
        )
        concat_inputs.append(f"[segment{index}]")
        if index < len(segment_paths) - 1:
            filters.append(
                f"aevalsrc=0:d={SCENE_GAP_MS / 1000:.3f}:s=48000,"
                f"aformat=sample_fmts=fltp:channel_layouts=stereo[gap{index}]"
            )
            concat_inputs.append(f"[gap{index}]")

    filters.append(
        "".join(concat_inputs)
        + f"concat=n={len(concat_inputs)}:v=0:a=1,"
        + "loudnorm=I=-16:TP=-1:LRA=11,"
        + f"adelay={PRE_ROLL_MS}|{PRE_ROLL_MS},"
        + f"apad=pad_dur={POST_ROLL_MS / 1000:.3f}[master]"
    )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    run(
        [
            "ffmpeg",
            "-y",
            *inputs,
            "-filter_complex",
            ";".join(filters),
            "-map",
            "[master]",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            str(output_path),
        ]
    )


async def generate_lesson(project_path: Path) -> dict[str, Any]:
    lesson_root = project_path.parent
    audio_root = lesson_root / "audio"
    segments_root = audio_root / "segments"
    project = json.loads(project_path.read_text())
    segment_records: list[dict[str, Any]] = []
    all_words: list[dict[str, Any]] = []
    segment_paths: list[Path] = []
    cursor_ms = PRE_ROLL_MS

    for scene_index, scene in enumerate(project["scenes"]):
        text = scene["spokenText"]
        segment_path = segments_root / f"{scene_index + 1:02d}-{scene['id']}.mp3"
        local_words = await synthesize_segment(text, segment_path)
        segment_duration_ms = duration_ms(segment_path)
        timing_path = segments_root / f"{scene_index + 1:02d}-{scene['id']}.words.json"
        timing_path.write_text(json.dumps({"words": local_words}, indent=2) + "\n")
        sha256 = hashlib.sha256(segment_path.read_bytes()).hexdigest()

        for local_word in local_words:
            all_words.append(
                {
                    "index": len(all_words),
                    "text": local_word["text"],
                    "startMs": cursor_ms + local_word["startMs"],
                    "endMs": cursor_ms + local_word["endMs"],
                }
            )

        segment_records.append(
            {
                "id": f"segment-{scene_index + 1:02d}",
                "sceneId": scene["id"],
                "spokenText": text,
                "audioPath": str(segment_path.relative_to(lesson_root)),
                "timingsPath": str(timing_path.relative_to(lesson_root)),
                "durationMs": segment_duration_ms,
                "contextBefore": project["scenes"][scene_index - 1]["spokenText"]
                if scene_index
                else None,
                "contextAfter": project["scenes"][scene_index + 1]["spokenText"]
                if scene_index + 1 < len(project["scenes"])
                else None,
                "sha256": sha256,
            }
        )
        segment_paths.append(segment_path)
        cursor_ms += segment_duration_ms
        if scene_index + 1 < len(project["scenes"]):
            cursor_ms += SCENE_GAP_MS

    master_path = audio_root / "master.wav"
    build_master(segment_paths, master_path)
    master_duration_ms = duration_ms(master_path)
    words_path = audio_root / "words.json"
    words_path.write_text(json.dumps({"words": all_words}, indent=2) + "\n")
    request = {
        "provider": "edge-tts",
        "reason": "ElevenLabs was preferred, but no API credential was configured.",
        "voiceProfile": "gentle-guide",
        "voice": VOICE,
        "delivery": "Soft, patient, unhurried female technical teacher.",
        "rate": RATE,
        "pitch": PITCH,
        "volume": VOLUME,
    }
    (audio_root / "request.json").write_text(json.dumps(request, indent=2) + "\n")
    manifest = {
        "version": 1,
        "provider": "custom",
        "providerLabel": "edge-tts",
        "voiceProfile": "gentle-guide",
        "voiceId": VOICE,
        "preRollMs": PRE_ROLL_MS,
        "postRollMs": POST_ROLL_MS,
        "sceneGapMs": SCENE_GAP_MS,
        "integratedLoudnessLufs": -16,
        "truePeakDbtp": -1,
        "masterPath": "audio/master.wav",
        "masterDurationMs": master_duration_ms,
        "segments": segment_records,
        "words": all_words,
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    (audio_root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return {
        "lesson": project["id"],
        "durationMs": master_duration_ms,
        "words": len(all_words),
        "voice": VOICE,
    }


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--lesson",
        action="append",
        default=[],
        help="Regenerate only a lesson id such as evaluation. Repeat for multiple lessons.",
    )
    arguments = parser.parse_args()
    projects = sorted(ROOT.glob("lessons/*/video.project.json"))
    if arguments.lesson:
        requested = set(arguments.lesson)
        projects = [
            project_path
            for project_path in projects
            if json.loads(project_path.read_text())["id"].removeprefix(
                "build-an-llm-from-first-principles-"
            )
            in requested
        ]
    if not projects:
        raise RuntimeError("No lesson video projects found. Run generate-course.mjs first.")
    results = []
    for project_path in projects:
        result = await generate_lesson(project_path)
        results.append(result)
        print(
            f"{result['lesson']}\t{result['durationMs'] / 1000:.1f}s\t"
            f"{result['words']} words\t{result['voice']}",
            flush=True,
        )
    print(json.dumps({"lessons": len(results), "results": results}, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
