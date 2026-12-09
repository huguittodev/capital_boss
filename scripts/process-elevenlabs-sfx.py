#!/usr/bin/env python3
"""
Capital Boss — Obsidian Audio System ElevenLabs Post-Processor & QC
------------------------------------------------------------------
Reads decoded ElevenLabs Pro PCM WAVs from scratch/elevenlabs-decoded/,
applies warm Butterworth mobile-speaker filtering, tight <2 ms onset trimming,
natural 140-175 ms musical coin ring shaping for tap_money_1..7, smooth cosine
tail fades, and peak normalization cleanly below 0 dBFS.

Usage:
  python3 scripts/process-elevenlabs-sfx.py
"""

from __future__ import annotations

import array
import json
import math
import os
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, 'assets', 'audio')
RAW_DIR = '/home/huguitto/.gemini/antigravity/brain/ad1c2b20-c472-4108-a244-c8d4984beab6/scratch/elevenlabs-raw'
DECODED_DIR = '/home/huguitto/.gemini/antigravity/brain/ad1c2b20-c472-4108-a244-c8d4984beab6/scratch/elevenlabs-decoded'
MANIFEST_PATH = os.path.join(RAW_DIR, 'manifest.json')
TWO_PI = 2.0 * math.pi

# 7 refined Obsidian tactile tap variants derived from obsidian_tap_a (luxury watch-crown / brushed metal click)
COIN_POOL_SPECS = [
    ('obsidian_tap_a', 1.00, 88.0, 0.87),
    ('obsidian_tap_a', 1.04, 82.0, 0.86),
    ('obsidian_tap_a', 0.96, 94.0, 0.85),
    ('obsidian_tap_a', 1.02, 84.0, 0.87),
    ('obsidian_tap_a', 0.94, 98.0, 0.86),
    ('obsidian_tap_a', 1.06, 78.0, 0.86),
    ('obsidian_tap_a', 0.98, 90.0, 0.85),
]

# Unused keys removed to keep the production bundle lean & minimalist
SKIPPED_GENERAL_IDS = {
    'vault_close',
    'achievement_unlocked',
}


def biquad_lowpass(samples: list[float], cutoff_hz: float, q: float, sr: int) -> list[float]:
    if not samples or cutoff_hz >= sr * 0.45:
        return list(samples)
    w0 = TWO_PI * cutoff_hz / sr
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * max(q, 0.25))
    b0 = (1.0 - cos_w0) * 0.5
    b1 = 1.0 - cos_w0
    b2 = b0
    a0 = 1.0 + alpha
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha
    b0 /= a0
    b1 /= a0
    b2 /= a0
    a1 /= a0
    a2 /= a0
    x1 = x2 = y1 = y2 = 0.0
    out = [0.0] * len(samples)
    for i, x0 in enumerate(samples):
        y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        out[i] = y0
        x2, x1 = x1, x0
        y2, y1 = y1, y0
    return out


def resample_linear(samples: list[float], pitch_ratio: float) -> list[float]:
    if abs(pitch_ratio - 1.0) < 1e-4 or len(samples) < 4:
        return list(samples)
    out_len = max(16, int(len(samples) / pitch_ratio))
    out = [0.0] * out_len
    max_idx = len(samples) - 1
    for i in range(out_len):
        pos = i * pitch_ratio
        idx = int(pos)
        if idx >= max_idx:
            out[i] = samples[max_idx]
        else:
            frac = pos - idx
            out[i] = samples[idx] * (1.0 - frac) + samples[idx + 1] * frac
    return out


def load_decoded_floats(item_id: str, expected_sr: int) -> list[float]:
    wav_path = os.path.join(DECODED_DIR, f'{item_id}.wav')
    if not os.path.exists(wav_path):
        raise FileNotFoundError(f'Decoded PCM WAV missing at {wav_path}; run scratch/decode_mp3s_chromium.mjs first.')
    with wave.open(wav_path, 'rb') as wf:
        if wf.getnchannels() != 1 or wf.getsampwidth() != 2 or wf.getframerate() != expected_sr:
            raise ValueError(
                f'Unexpected WAV format for {item_id}: ch={wf.getnchannels()} sw={wf.getsampwidth()} sr={wf.getframerate()}'
            )
        raw = wf.readframes(wf.getnframes())
    arr = array.array('h')
    arr.frombytes(raw)
    return [s / 32768.0 for s in arr]


def process_tap_coin(
    samples: list[float],
    sr: int,
    pitch_ratio: float,
    target_ms: float,
    target_peak: float,
) -> list[float]:
    if not samples:
        raise ValueError('Empty tap audio')
    warm = biquad_lowpass(samples, 5800.0, 0.707, sr)
    abs_vals = [abs(x) for x in warm]
    raw_peak = max(abs_vals)
    if raw_peak < 1e-4:
        raise ValueError('Silent tap audio')

    # Anchor cleanly just before the primary tactile transient
    peak_idx = abs_vals.index(raw_peak)
    back_limit = max(0, peak_idx - int(0.015 * sr))
    onset_idx = peak_idx
    thresh = raw_peak * 0.08
    for i in range(peak_idx, back_limit - 1, -1):
        if abs_vals[i] >= thresh:
            onset_idx = i
    onset_idx = max(0, onset_idx - int(0.0012 * sr))

    raw_slice_len = min(len(warm) - onset_idx, int((target_ms * pitch_ratio * 1.15 / 1000.0) * sr))
    sliced = warm[onset_idx:onset_idx + raw_slice_len]
    pitched = resample_linear(sliced, pitch_ratio)

    target_len = max(int(0.074 * sr), min(len(pitched), int((target_ms / 1000.0) * sr)))
    out = pitched[:target_len]
    n = len(out)

    fade_in = max(1, min(int(0.0010 * sr), n // 12))
    fade_out = max(1, min(int(0.030 * sr), n // 2))
    for i in range(fade_in):
        out[i] *= i / fade_in
    for k in range(fade_out):
        pos = n - 1 - k
        ratio = k / max(1, fade_out - 1)
        out[pos] *= 0.5 - 0.5 * math.cos(math.pi * ratio)

    peak = max(abs(x) for x in out)
    if peak < 1e-4:
        raise ValueError('Silent processed coin segment')
    scale = target_peak / peak
    return [max(-0.98, min(0.98, x * scale)) for x in out]


def process_general_sfx(samples: list[float], sr: int) -> list[float]:
    if not samples:
        raise ValueError('Empty SFX audio')
    warm = biquad_lowpass(samples, 9800.0, 0.707, sr)
    abs_vals = [abs(x) for x in warm]
    raw_peak = max(abs_vals)
    if raw_peak < 1e-4:
        raise ValueError('Silent SFX audio')

    start_thresh = max(raw_peak * 0.025, 0.003)
    end_thresh = max(raw_peak * 0.008, 0.0015)

    onset_idx = 0
    for i, a in enumerate(abs_vals):
        if a >= start_thresh:
            onset_idx = max(0, i - int(0.002 * sr))
            break

    last_idx = len(warm) - 1
    for i in range(len(abs_vals) - 1, onset_idx, -1):
        if abs_vals[i] >= end_thresh:
            last_idx = min(len(warm) - 1, i + int(0.028 * sr))
            break

    segment = warm[onset_idx:last_idx + 1]
    if len(segment) < int(0.08 * sr):
        segment = warm[onset_idx:min(len(warm), onset_idx + int(0.28 * sr))]

    n = len(segment)
    fade_in = max(1, min(int(0.0015 * sr), n // 12))
    fade_out = max(1, min(int(0.032 * sr), n // 4))

    out = list(segment)
    for i in range(fade_in):
        out[i] *= i / fade_in
    for k in range(fade_out):
        pos = n - 1 - k
        ratio = k / max(1, fade_out - 1)
        out[pos] *= 0.5 - 0.5 * math.cos(math.pi * ratio)

    peak = max(abs(x) for x in out)
    if peak < 1e-4:
        raise ValueError('Silent processed SFX')
    target_peak = 0.90  # -0.92 dBFS
    scale = target_peak / peak
    return [max(-0.98, min(0.98, x * scale)) for x in out]


def process_brand_whoosh(samples: list[float], sr: int) -> list[float]:
    if not samples:
        raise ValueError('Empty brand whoosh audio')
    warm = biquad_lowpass(samples, 8500.0, 0.707, sr)
    abs_vals = [abs(x) for x in warm]
    raw_peak = max(abs_vals)
    if raw_peak < 1e-4:
        raise ValueError('Silent brand whoosh')

    end_thresh = max(raw_peak * 0.005, 0.001)
    last_idx = len(warm) - 1
    for i in range(len(abs_vals) - 1, 0, -1):
        if abs_vals[i] >= end_thresh:
            last_idx = min(len(warm) - 1, i + int(0.060 * sr))
            break

    segment = list(warm[:last_idx + 1])
    n = len(segment)
    fade_in = max(1, min(int(0.028 * sr), n // 6))
    fade_out = max(1, min(int(0.140 * sr), n // 3))

    for i in range(fade_in):
        ratio = i / max(1, fade_in - 1)
        segment[i] *= 0.5 - 0.5 * math.cos(math.pi * ratio)
    for k in range(fade_out):
        pos = n - 1 - k
        ratio = k / max(1, fade_out - 1)
        segment[pos] *= 0.5 - 0.5 * math.cos(math.pi * ratio)

    peak = max(abs(x) for x in segment)
    scale = 0.88 / peak
    return [max(-0.98, min(0.98, x * scale)) for x in segment]


def write_wav_mono16(path: str, samples: list[float], sr: int) -> tuple[float, float, float, float, int]:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pcm = array.array('h')
    sq_sum = 0.0
    peak = 0.0
    zc = 0
    prev_neg = False
    for idx, x in enumerate(samples):
        clamped = max(-0.9999, min(0.9999, x))
        val = int(round(clamped * 32767.0))
        pcm.append(val)
        norm = val / 32768.0
        sq_sum += norm * norm
        if abs(norm) > peak:
            peak = abs(norm)
        is_neg = val < 0
        if idx > 0 and is_neg != prev_neg:
            zc += 1
        prev_neg = is_neg

    with wave.open(path, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())

    duration_s = len(samples) / sr
    rms = math.sqrt(sq_sum / max(1, len(samples)))
    zcr_hz = (zc / 2.0) / max(1e-6, duration_s)
    size_bytes = os.path.getsize(path)
    return duration_s, peak, rms, zcr_hz, size_bytes


def folder_size_bytes(root_dir: str) -> int:
    total = 0
    for dirpath, _, filenames in os.walk(root_dir):
        for fn in filenames:
            fp = os.path.join(dirpath, fn)
            if os.path.isfile(fp):
                total += os.path.getsize(fp)
    return total


def main() -> None:
    if not os.path.exists(MANIFEST_PATH):
        raise FileNotFoundError(f'Manifest missing at {MANIFEST_PATH}')

    with open(MANIFEST_PATH, 'r', encoding='utf-8') as f:
        manifest = json.load(f)

    items = manifest.get('items', {})
    if not items:
        raise RuntimeError('No items found in ElevenLabs manifest')

    qc_rows: list[dict[str, object]] = []

    # 1. Refined Obsidian tactile 7-variant tap pool from obsidian_tap_a
    obsidian_base = load_decoded_floats('obsidian_tap_a', 44100)
    for i, (_base_id, pitch_ratio, target_ms, target_peak) in enumerate(COIN_POOL_SPECS, start=1):
        processed = process_tap_coin(obsidian_base, 44100, pitch_ratio, target_ms, target_peak)
        rel_target = f'sfx/economy/tap_money_{i}.wav'
        out_path = os.path.join(AUDIO_DIR, rel_target)
        dur_s, peak, rms, zcr_hz, size_bytes = write_wav_mono16(out_path, processed, 44100)
        qc_rows.append(
            {
                'id': f'tap_money_{i}',
                'target': rel_target,
                'dur_ms': round(dur_s * 1000.0, 1),
                'peak': round(peak, 3),
                'rms': round(rms, 4),
                'zcr': round(zcr_hz),
                'kb': round(size_bytes / 1024.0, 1),
            }
        )

    # 2. Brand logo intro whoosh (44.1 kHz smooth cinematic air swell)
    whoosh_base = load_decoded_floats('wildmind_whoosh_b', 44100)
    whoosh_processed = process_brand_whoosh(whoosh_base, 44100)
    whoosh_path = os.path.join(AUDIO_DIR, 'brand/wildmind_intro.wav')
    dur_s, peak, rms, zcr_hz, size_bytes = write_wav_mono16(whoosh_path, whoosh_processed, 44100)
    qc_rows.append(
        {
            'id': 'wildmind_intro',
            'target': 'brand/wildmind_intro.wav',
            'dur_ms': round(dur_s * 1000.0, 1),
            'peak': round(peak, 3),
            'rms': round(rms, 4),
            'zcr': round(zcr_hz),
            'kb': round(size_bytes / 1024.0, 1),
        }
    )

    # 3. General active ElevenLabs SFX (32 kHz warm master)
    for item_id, entry in items.items():
        if (
            item_id.startswith('tap_money_')
            or item_id.startswith('coin_new_')
            or item_id.startswith('obsidian_tap_')
            or item_id.startswith('wildmind_whoosh_')
            or item_id in SKIPPED_GENERAL_IDS
        ):
            continue
        rel_target = entry['target']
        out_path = os.path.join(AUDIO_DIR, rel_target)
        decoded = load_decoded_floats(item_id, 32000)
        processed = process_general_sfx(decoded, 32000)
        dur_s, peak, rms, zcr_hz, size_bytes = write_wav_mono16(out_path, processed, 32000)
        qc_rows.append(
            {
                'id': item_id,
                'target': rel_target,
                'dur_ms': round(dur_s * 1000.0, 1),
                'peak': round(peak, 3),
                'rms': round(rms, 4),
                'zcr': round(zcr_hz),
                'kb': round(size_bytes / 1024.0, 1),
            }
        )

    qc_rows.sort(key=lambda r: str(r['id']))
    print(f'Processed {len(qc_rows)} active ElevenLabs SFX assets:')
    for row in qc_rows:
        if str(row['id']).startswith('tap_money_') or str(row['id']) == 'wildmind_intro':
            print(
                f"  {str(row['id']):24s} -> {str(row['target']):40s} "
                f"{row['dur_ms']:6.1f} ms | zcr={row['zcr']:4d} Hz | pk={row['peak']:.3f} | rms={row['rms']:.4f} | {row['kb']:5.1f} KB"
            )

    total_bytes = folder_size_bytes(AUDIO_DIR)
    print(f'Total assets/audio/ size: {total_bytes / (1024 * 1024):.2f} MB')


if __name__ == '__main__':
    main()
