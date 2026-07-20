#!/usr/bin/env python3
"""Generate a local Kokoro voiceover with native token timestamps."""

from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from kokoro import KPipeline


ROOT = Path(__file__).resolve().parent
AUDIO = ROOT / "audio"
SEGMENTS = AUDIO / "segments"
VOICE = "bf_emma"
SPEED = 0.94
SAMPLE_RATE = 24_000
LEAD_SECONDS = 0.35
SCENE_PAUSE_SECONDS = 0.42
TAIL_SECONDS = 0.65
TOKEN_RE = re.compile(r"[^\W_]+(?:['’][^\W_]+)*", re.UNICODE)


def tokens(text: str) -> list[str]:
    return [item.lower().replace("’", "'") for item in TOKEN_RE.findall(text)]


def main() -> None:
    AUDIO.mkdir(exist_ok=True)
    SEGMENTS.mkdir(exist_ok=True)
    manifest = json.loads((ROOT / "video.project.json").read_text())
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    pipeline = KPipeline(lang_code="b", repo_id="hexgrad/Kokoro-82M", device=device)
    combined = [np.zeros(round(LEAD_SECONDS * SAMPLE_RATE), dtype=np.float32)]
    cursor = LEAD_SECONDS
    global_words = []
    summary = []

    for scene_index, scene in enumerate(manifest["scenes"]):
        text = scene["narration"]
        expected = tokens(text)
        scene_audio_parts = []
        scene_words = []
        local_cursor = 0.0
        results = list(pipeline(text, voice=VOICE, speed=SPEED))
        for result in results:
            if result.audio is None or result.tokens is None:
                raise RuntimeError(f"Kokoro returned incomplete output for {scene['id']}")
            samples = result.audio.detach().to("cpu").numpy().astype(np.float32)
            scene_audio_parts.append(samples)
            for token in result.tokens:
                if not tokens(token.text):
                    continue
                if token.start_ts is None or token.end_ts is None:
                    raise RuntimeError(f"Untimed Kokoro token in {scene['id']}")
                scene_words.append({
                    "text": token.text,
                    "startMs": round((cursor + local_cursor + float(token.start_ts)) * 1000),
                    "endMs": round((cursor + local_cursor + float(token.end_ts)) * 1000),
                })
            local_cursor += len(samples) / SAMPLE_RATE

        actual = [piece for entry in scene_words for piece in tokens(entry["text"])]
        if actual != expected:
            raise RuntimeError(f"Token mismatch in {scene['id']}: expected {expected}, got {actual}")
        scene_audio = np.concatenate(scene_audio_parts)
        sf.write(SEGMENTS / f"{scene_index + 1:02d}-{scene['id']}.wav", scene_audio, SAMPLE_RATE, subtype="PCM_16")
        combined.append(scene_audio)
        global_words.extend(scene_words)
        duration = len(scene_audio) / SAMPLE_RATE
        summary.append({"id": scene["id"], "seconds": round(duration, 3), "words": len(expected)})
        cursor += duration
        if scene_index < len(manifest["scenes"]) - 1:
            combined.append(np.zeros(round(SCENE_PAUSE_SECONDS * SAMPLE_RATE), dtype=np.float32))
            cursor += SCENE_PAUSE_SECONDS

    combined.append(np.zeros(round(TAIL_SECONDS * SAMPLE_RATE), dtype=np.float32))
    full_audio = np.concatenate(combined)
    sf.write(AUDIO / "voiceover.wav", full_audio, SAMPLE_RATE, subtype="PCM_16")
    (AUDIO / "words.json").write_text(json.dumps({"words": global_words}, indent=2) + "\n")
    metadata = {
        "engine": "Kokoro-82M", "packageVersion": "0.9.4", "voice": VOICE,
        "language": "British English", "speed": SPEED, "sampleRate": SAMPLE_RATE,
        "device": device, "nativeTokenTimestamps": True,
        "durationSeconds": round(len(full_audio) / SAMPLE_RATE, 3), "scenes": summary,
    }
    (AUDIO / "voice-metadata.json").write_text(json.dumps(metadata, indent=2) + "\n")
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()
