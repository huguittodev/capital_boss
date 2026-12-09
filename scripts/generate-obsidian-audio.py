#!/usr/bin/env python3
"""
Capital Boss — Obsidian Audio System Procedural Generator
----------------------------------------------------------
Synthesizes 100% original, royalty-free, Content-ID-safe studio SFX,
Wildmind Games brand sonic signature, and seamless ambient background music
using Python standard library DSP (additive + FM synthesis, ADSR envelopes,
biquad filtering, multi-tap stereo reverb, loop crossfading, peak normalization).
"""

from __future__ import annotations

import array
import math
import os
import random
import wave

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, 'assets', 'audio')

SFX_SR = 44100
BGM_SR = 22050
TWO_PI = 2.0 * math.pi


def ensure_dir(path: str) -> None:
    os.makedirs(path, exist_ok=True)


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def smooth_adsr(t: float, duration: float, attack: float, decay: float, sustain: float, release: float) -> float:
    if t < 0.0 or t >= duration:
        return 0.0
    rel_start = max(attack + decay, duration - release)
    if t < attack:
        x = t / max(attack, 1e-6)
        return 0.5 - 0.5 * math.cos(math.pi * x)
    if t < attack + decay:
        x = (t - attack) / max(decay, 1e-6)
        return 1.0 - (1.0 - sustain) * (1.0 - math.exp(-3.5 * x)) / (1.0 - math.exp(-3.5))
    if t < rel_start:
        return sustain
    x = (t - rel_start) / max(duration - rel_start, 1e-6)
    return sustain * (0.5 + 0.5 * math.cos(math.pi * min(1.0, x)))


def soft_clip(x: float, drive: float = 1.15) -> float:
    return math.tanh(x * drive) / math.tanh(drive)


def biquad_lowpass(samples: list[float], cutoff_hz: float, q: float, sr: int) -> list[float]:
    w0 = TWO_PI * min(cutoff_hz, sr * 0.45) / sr
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * max(q, 0.2))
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


def biquad_bandpass(samples: list[float], center_hz: float, q: float, sr: int) -> list[float]:
    w0 = TWO_PI * min(center_hz, sr * 0.45) / sr
    cos_w0 = math.cos(w0)
    sin_w0 = math.sin(w0)
    alpha = sin_w0 / (2.0 * max(q, 0.2))
    b0 = alpha
    b1 = 0.0
    b2 = -alpha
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


def biquad_highpass(samples: list[float], cutoff_hz: float, q: float, sr: int) -> list[float]:
    w0 = TWO_PI * min(cutoff_hz, sr * 0.45) / sr
    cos_w0 = math.cos(w0)
    alpha = math.sin(w0) / (2.0 * max(q, 0.2))
    b0 = (1.0 + cos_w0) * 0.5
    b1 = -(1.0 + cos_w0)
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


def add_reverb_mono(samples: list[float], wet: float, sr: int, decay_scale: float = 1.0) -> list[float]:
    if wet <= 0.0:
        return samples
    taps_ms = [19, 31, 47, 73, 109, 151]
    gains = [0.42, 0.34, 0.26, 0.19, 0.13, 0.08]
    n = len(samples)
    wet_buf = [0.0] * n
    for t_ms, g in zip(taps_ms, gains):
        delay = max(1, int((t_ms * decay_scale * sr) / 1000))
        for i in range(delay, n):
            wet_buf[i] += samples[i - delay] * g
    wet_buf = biquad_lowpass(wet_buf, min(3600.0, sr * 0.38), 0.707, sr)
    return [samples[i] + wet * wet_buf[i] for i in range(n)]


def add_reverb_stereo(left: list[float], right: list[float], wet: float, sr: int) -> tuple[list[float], list[float]]:
    if wet <= 0.0:
        return left, right
    l_taps = [(23, 0.42), (41, 0.32), (67, 0.22), (113, 0.14), (173, 0.08)]
    r_taps = [(29, 0.42), (47, 0.31), (79, 0.21), (127, 0.13), (191, 0.08)]
    n = len(left)
    wl = [0.0] * n
    wr = [0.0] * n
    for t_ms, g in l_taps:
        d = max(1, int((t_ms * sr) / 1000))
        for i in range(d, n):
            wl[i] += left[i - d] * g + right[i - d] * (g * 0.35)
    for t_ms, g in r_taps:
        d = max(1, int((t_ms * sr) / 1000))
        for i in range(d, n):
            wr[i] += right[i - d] * g + left[i - d] * (g * 0.35)
    wl = biquad_lowpass(wl, min(3400.0, sr * 0.38), 0.707, sr)
    wr = biquad_lowpass(wr, min(3400.0, sr * 0.38), 0.707, sr)
    return (
        [left[i] + wet * wl[i] for i in range(n)],
        [right[i] + wet * wr[i] for i in range(n)],
    )


def remove_dc_and_normalize_mono(samples: list[float], target_peak: float = 0.88, trim_tail: bool = True) -> list[float]:
    if not samples:
        return []
    mean = sum(samples) / len(samples)
    centered = [s - mean for s in samples]
    # Fade edges 2ms to prevent any click
    fade = min(len(centered) // 8, int(0.002 * SFX_SR))
    for i in range(fade):
        w = i / max(1, fade)
        centered[i] *= w
        centered[-1 - i] *= w
    peak = max((abs(s) for s in centered), default=1.0)
    if peak > 1e-6:
        scale = target_peak / peak
        centered = [soft_clip(s * scale, 1.05) for s in centered]
    if trim_tail and len(centered) > 512:
        thresh = 0.0025
        end = len(centered)
        while end > 512 and abs(centered[end - 1]) < thresh:
            end -= 1
        end = min(len(centered), end + int(0.012 * SFX_SR))
        centered = centered[:end]
        fade_out = min(len(centered) // 6, int(0.01 * SFX_SR))
        for i in range(fade_out):
            centered[-1 - i] *= i / max(1, fade_out)
    return centered


def write_mono_wav(rel_path: str, samples: list[float], sr: int = SFX_SR) -> float:
    full_path = os.path.join(AUDIO_DIR, rel_path)
    ensure_dir(os.path.dirname(full_path))
    pcm = array.array('h')
    max_amp = 0.0
    for s in samples:
        clamped = max(-0.98, min(0.98, s))
        max_amp = max(max_amp, abs(clamped))
        pcm.append(int(clamped * 32767.0))
    with wave.open(full_path, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return max_amp


def write_stereo_wav(rel_path: str, left: list[float], right: list[float], sr: int) -> float:
    full_path = os.path.join(AUDIO_DIR, rel_path)
    ensure_dir(os.path.dirname(full_path))
    pcm = array.array('h')
    max_amp = 0.0
    for l_val, r_val in zip(left, right):
        lc = max(-0.98, min(0.98, l_val))
        rc = max(-0.98, min(0.98, r_val))
        max_amp = max(max_amp, abs(lc), abs(rc))
        pcm.append(int(lc * 32767.0))
        pcm.append(int(rc * 32767.0))
    with wave.open(full_path, 'wb') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return max_amp


def synth_fm_bell(
    buf: list[float],
    start_s: float,
    dur_s: float,
    freq: float,
    amp: float,
    mod_ratio: float = 2.0,
    mod_index: float = 1.6,
    attack_s: float = 0.004,
    bright: float = 0.65,
    sr: int = SFX_SR,
) -> None:
    start_i = max(0, int(start_s * sr))
    n_len = int(dur_s * sr)
    end_i = min(len(buf), start_i + n_len)
    mod_freq = freq * mod_ratio
    for idx in range(start_i, end_i):
        t = (idx - start_i) / sr
        env = smooth_adsr(t, dur_s, attack_s, max(0.02, dur_s * 0.45), 0.18, max(0.02, dur_s * 0.45))
        mod_env = math.exp(-t * (6.0 + (1.0 - bright) * 6.0))
        mod = math.sin(TWO_PI * mod_freq * t) * mod_index * mod_env
        car = math.sin(TWO_PI * freq * t + mod)
        sub_h = 0.28 * math.sin(TWO_PI * (freq * 2.0) * t) * math.exp(-t * 9.0) * bright
        buf[idx] += amp * env * (car + sub_h)


def synth_sub_thump(
    buf: list[float],
    start_s: float,
    dur_s: float,
    f_start: float,
    f_end: float,
    amp: float,
    sr: int = SFX_SR,
) -> None:
    start_i = max(0, int(start_s * sr))
    end_i = min(len(buf), start_i + int(dur_s * sr))
    phase = 0.0
    for idx in range(start_i, end_i):
        t = (idx - start_i) / sr
        p = t / max(dur_s, 1e-6)
        freq = f_end + (f_start - f_end) * math.exp(-t * 18.0)
        phase += TWO_PI * freq / sr
        env = smooth_adsr(t, dur_s, 0.003, dur_s * 0.4, 0.25, dur_s * 0.5)
        buf[idx] += amp * env * (math.sin(phase) + 0.15 * math.sin(phase * 2.0))


def synth_filtered_air(
    dur_s: float,
    center_hz: float,
    q: float,
    amp: float,
    seed: int,
    attack_s: float = 0.01,
    sr: int = SFX_SR,
) -> list[float]:
    rng = random.Random(seed)
    n = int(dur_s * sr)
    raw = [rng.uniform(-1.0, 1.0) for _ in range(n)]
    filtered = biquad_bandpass(raw, center_hz, q, sr)
    out = [0.0] * n
    for i in range(n):
        t = i / sr
        env = smooth_adsr(t, dur_s, attack_s, dur_s * 0.45, 0.15, dur_s * 0.45)
        out[i] = filtered[i] * env * amp
    return out


def mix_into(dest: list[float], src: list[float], start_s: float, gain: float = 1.0, sr: int = SFX_SR) -> None:
    start_i = max(0, int(start_s * sr))
    limit = min(len(dest) - start_i, len(src))
    for i in range(limit):
        dest[start_i + i] += src[i] * gain


def make_chord_sfx(
    dur_s: float,
    notes_midi: list[tuple[float, float, float]],
    bass_midi: float | None = None,
    reverb_wet: float = 0.26,
    air_hz: float | None = None,
    bright: float = 0.6,
    peak: float = 0.86,
) -> list[float]:
    n = int(dur_s * SFX_SR)
    buf = [0.0] * n
    if bass_midi is not None:
        bf = midi_to_hz(bass_midi)
        synth_sub_thump(buf, 0.0, min(dur_s * 0.7, 0.42), bf * 1.15, bf, 0.42)
    for start_s, midi, gain in notes_midi:
        rem = max(0.08, dur_s - start_s)
        synth_fm_bell(buf, start_s, rem, midi_to_hz(midi), gain, mod_ratio=2.0, mod_index=1.35, bright=bright)
    if air_hz is not None:
        air = synth_filtered_air(min(dur_s * 0.65, 0.32), air_hz, 1.8, 0.22, seed=int(air_hz))
        mix_into(buf, air, 0.0, 1.0)
    buf = biquad_lowpass(buf, 8800.0, 0.707, SFX_SR)
    buf = add_reverb_mono(buf, reverb_wet, SFX_SR)
    return remove_dc_and_normalize_mono(buf, target_peak=peak)


def generate_sfx_catalog() -> list[tuple[str, float, float]]:
    results: list[tuple[str, float, float]] = []

    def emit(rel: str, samples: list[float]) -> None:
        pk = write_mono_wav(rel, samples, SFX_SR)
        results.append((rel, len(samples) / SFX_SR, pk))

    # --- UI SFX (short, crisp, discreet) ---
    # ui_tap
    buf = [0.0] * int(0.055 * SFX_SR)
    synth_sub_thump(buf, 0.0, 0.045, 980.0, 420.0, 0.45)
    synth_fm_bell(buf, 0.0, 0.045, midi_to_hz(84), 0.35, mod_ratio=1.5, mod_index=0.6, attack_s=0.002, bright=0.35)
    emit('sfx/ui/ui_tap.wav', remove_dc_and_normalize_mono(biquad_lowpass(buf, 4200.0, 0.7, SFX_SR), 0.68))

    # ui_confirm
    emit('sfx/ui/ui_confirm.wav', make_chord_sfx(0.18, [(0.0, 69, 0.55), (0.045, 76, 0.65)], reverb_wet=0.14, bright=0.5, peak=0.75))

    # ui_cancel
    emit('sfx/ui/ui_cancel.wav', make_chord_sfx(0.16, [(0.0, 74, 0.52), (0.045, 67, 0.48)], reverb_wet=0.12, bright=0.35, peak=0.72))

    # ui_navigation
    nav_buf = synth_filtered_air(0.075, 1850.0, 1.9, 0.5, seed=107, attack_s=0.006)
    synth_fm_bell(nav_buf, 0.0, 0.07, midi_to_hz(74), 0.32, mod_ratio=1.0, mod_index=0.4, attack_s=0.005, bright=0.3)
    emit('sfx/ui/ui_navigation.wav', remove_dc_and_normalize_mono(biquad_lowpass(nav_buf, 4800.0, 0.7, SFX_SR), 0.65))

    # ui_modal_open
    emit('sfx/ui/ui_modal_open.wav', make_chord_sfx(0.24, [(0.0, 65, 0.42), (0.035, 72, 0.55)], reverb_wet=0.22, air_hz=2400.0, bright=0.45, peak=0.72))

    # ui_error (gentle muted double low thump)
    ebuf = [0.0] * int(0.22 * SFX_SR)
    synth_sub_thump(ebuf, 0.0, 0.09, 195.0, 140.0, 0.6)
    synth_sub_thump(ebuf, 0.085, 0.11, 165.0, 118.0, 0.55)
    emit('sfx/ui/ui_error.wav', remove_dc_and_normalize_mono(biquad_lowpass(ebuf, 950.0, 0.7, SFX_SR), 0.78))

    # ui_notification
    emit('sfx/ui/ui_notification.wav', make_chord_sfx(0.32, [(0.0, 76, 0.48), (0.075, 83, 0.62)], reverb_wet=0.25, bright=0.58, peak=0.76))

    # ui_toggle
    tbuf = [0.0] * int(0.065 * SFX_SR)
    synth_sub_thump(tbuf, 0.0, 0.04, 1150.0, 560.0, 0.48)
    synth_fm_bell(tbuf, 0.01, 0.05, midi_to_hz(81), 0.36, mod_ratio=1.5, mod_index=0.5, attack_s=0.002, bright=0.4)
    emit('sfx/ui/ui_toggle.wav', remove_dc_and_normalize_mono(biquad_lowpass(tbuf, 4400.0, 0.7, SFX_SR), 0.66))

    # --- Economy SFX ---
    # 3 subtle tap_money variants (warm fintech velvet click + clean octave crystal glow — non-fatiguing at 10 CPS)
    for idx, (midi_root, sub_start) in enumerate([(72.0, 320.0), (72.55, 336.0), (71.55, 308.0)], start=1):
        tlen = int(0.092 * SFX_SR)
        tbuf = [0.0] * tlen
        synth_sub_thump(tbuf, 0.0, 0.045, sub_start, sub_start * 0.48, 0.38)
        synth_fm_bell(tbuf, 0.0, 0.085, midi_to_hz(midi_root), 0.58, mod_ratio=2.0, mod_index=0.85, attack_s=0.002, bright=0.45)
        synth_fm_bell(tbuf, 0.006, 0.075, midi_to_hz(midi_root + 12.0), 0.24, mod_ratio=1.0, mod_index=0.2, attack_s=0.003, bright=0.3)
        tbuf = biquad_lowpass(tbuf, 5400.0, 0.707, SFX_SR)
        tbuf = add_reverb_mono(tbuf, 0.10, SFX_SR, decay_scale=0.6)
        emit(f'sfx/economy/tap_money_{idx}.wav', remove_dc_and_normalize_mono(tbuf, 0.72))

    emit('sfx/economy/purchase_success.wav', make_chord_sfx(0.38, [(0.0, 67, 0.48), (0.045, 74, 0.52), (0.095, 79, 0.6)], bass_midi=43, reverb_wet=0.24, bright=0.6, peak=0.84))
    emit('sfx/economy/sale_success.wav', make_chord_sfx(0.42, [(0.0, 65, 0.42), (0.05, 69, 0.48), (0.10, 72, 0.54), (0.16, 77, 0.6)], bass_midi=41, reverb_wet=0.26, air_hz=3000.0, bright=0.62, peak=0.84))
    emit('sfx/economy/investment_buy.wav', make_chord_sfx(0.34, [(0.0, 64, 0.45), (0.05, 71, 0.52), (0.10, 76, 0.58)], bass_midi=40, reverb_wet=0.22, bright=0.58, peak=0.82))
    emit('sfx/economy/investment_sell.wav', make_chord_sfx(0.36, [(0.0, 62, 0.44), (0.045, 66, 0.48), (0.09, 69, 0.54), (0.145, 74, 0.6)], bass_midi=38, reverb_wet=0.24, bright=0.62, peak=0.82))

    ibuf = [0.0] * int(0.25 * SFX_SR)
    synth_sub_thump(ibuf, 0.0, 0.1, 160.0, 108.0, 0.65)
    synth_sub_thump(ibuf, 0.095, 0.13, 138.0, 92.0, 0.6)
    emit('sfx/economy/insufficient_funds.wav', remove_dc_and_normalize_mono(biquad_lowpass(ibuf, 820.0, 0.7, SFX_SR), 0.78))

    emit('sfx/economy/offline_income_claim.wav', make_chord_sfx(0.68, [(0.0, 60, 0.42), (0.06, 64, 0.44), (0.12, 67, 0.48), (0.18, 71, 0.52), (0.25, 74, 0.58)], bass_midi=36, reverb_wet=0.34, air_hz=3200.0, bright=0.66, peak=0.88))
    emit('sfx/economy/tap_upgrade.wav', make_chord_sfx(0.36, [(0.0, 62, 0.45), (0.055, 69, 0.52), (0.11, 74, 0.6), (0.16, 78, 0.55)], bass_midi=38, reverb_wet=0.22, bright=0.68, peak=0.84))
    emit('sfx/economy/income_boost.wav', make_chord_sfx(0.50, [(0.0, 55, 0.36), (0.06, 62, 0.46), (0.13, 69, 0.54), (0.20, 74, 0.6)], bass_midi=43, reverb_wet=0.30, air_hz=2600.0, bright=0.7, peak=0.86))
    emit('sfx/economy/rewarded_ad_success.wav', make_chord_sfx(0.56, [(0.0, 63, 0.42), (0.06, 70, 0.5), (0.13, 74, 0.54), (0.21, 79, 0.62)], bass_midi=39, reverb_wet=0.30, air_hz=2800.0, bright=0.65, peak=0.86))

    # --- Business SFX ---
    emit('sfx/business/business_open.wav', make_chord_sfx(0.64, [(0.0, 60, 0.46), (0.06, 67, 0.5), (0.13, 71, 0.54), (0.21, 76, 0.62)], bass_midi=36, reverb_wet=0.32, air_hz=2400.0, bright=0.64, peak=0.88))
    emit('sfx/business/business_upgrade.wav', make_chord_sfx(0.42, [(0.0, 62, 0.46), (0.06, 69, 0.52), (0.13, 76, 0.6)], bass_midi=38, reverb_wet=0.25, bright=0.65, peak=0.84))
    emit('sfx/business/employee_hire.wav', make_chord_sfx(0.32, [(0.0, 64, 0.44), (0.055, 68, 0.48), (0.11, 71, 0.55)], reverb_wet=0.22, bright=0.55, peak=0.78))
    emit('sfx/business/employee_fire.wav', make_chord_sfx(0.28, [(0.0, 64, 0.46), (0.065, 59, 0.48)], bass_midi=40, reverb_wet=0.18, bright=0.32, peak=0.75))
    emit('sfx/business/project_started.wav', make_chord_sfx(0.35, [(0.0, 57, 0.44), (0.055, 64, 0.5), (0.11, 71, 0.56)], reverb_wet=0.24, air_hz=2200.0, bright=0.56, peak=0.80))
    emit('sfx/business/project_completed.wav', make_chord_sfx(0.54, [(0.0, 62, 0.44), (0.06, 66, 0.48), (0.12, 69, 0.54), (0.19, 74, 0.64)], bass_midi=38, reverb_wet=0.30, bright=0.66, peak=0.86))
    emit('sfx/business/product_launch.wav', make_chord_sfx(0.68, [(0.0, 55, 0.4), (0.06, 67, 0.48), (0.12, 74, 0.55), (0.20, 81, 0.65)], bass_midi=36, reverb_wet=0.34, air_hz=3600.0, bright=0.74, peak=0.88))
    emit('sfx/business/contract_signed.wav', make_chord_sfx(0.40, [(0.0, 65, 0.44), (0.055, 72, 0.52), (0.115, 79, 0.58)], bass_midi=41, reverb_wet=0.24, bright=0.58, peak=0.82))
    emit('sfx/business/holding_created.wav', make_chord_sfx(0.74, [(0.0, 57, 0.45), (0.07, 64, 0.5), (0.14, 71, 0.55), (0.22, 73, 0.62)], bass_midi=33, reverb_wet=0.36, air_hz=2500.0, bright=0.62, peak=0.88))
    emit('sfx/business/ecosystem_link_created.wav', make_chord_sfx(0.46, [(0.0, 66, 0.45), (0.065, 73, 0.52), (0.135, 78, 0.58)], bass_midi=42, reverb_wet=0.30, air_hz=3100.0, bright=0.64, peak=0.84))

    # --- Assets & Vault SFX ---
    emit('sfx/assets/vehicle_purchase.wav', make_chord_sfx(0.48, [(0.04, 55, 0.42), (0.09, 67, 0.52), (0.16, 74, 0.58)], bass_midi=35, reverb_wet=0.24, air_hz=1400.0, bright=0.58, peak=0.84))
    emit('sfx/assets/luxury_purchase.wav', make_chord_sfx(0.48, [(0.0, 71, 0.44), (0.06, 78, 0.52), (0.12, 85, 0.58)], reverb_wet=0.32, air_hz=4200.0, bright=0.70, peak=0.82))
    emit('sfx/assets/residence_purchase.wav', make_chord_sfx(0.68, [(0.0, 56, 0.44), (0.06, 64, 0.48), (0.13, 68, 0.54), (0.21, 78, 0.60)], bass_midi=40, reverb_wet=0.34, bright=0.62, peak=0.86))

    # vault_open (heavy damped latch + warm chime)
    vopen = make_chord_sfx(0.44, [(0.08, 60, 0.45), (0.15, 67, 0.52)], bass_midi=34, reverb_wet=0.28, air_hz=1200.0, bright=0.50, peak=0.84)
    emit('sfx/assets/vault_open.wav', vopen)

    # vault_close (precision sealed thud + lock click)
    vclose = [0.0] * int(0.36 * SFX_SR)
    synth_sub_thump(vclose, 0.0, 0.16, 145.0, 62.0, 0.72)
    synth_fm_bell(vclose, 0.06, 0.14, midi_to_hz(67), 0.38, mod_ratio=1.5, mod_index=0.6, attack_s=0.002, bright=0.35)
    vclose = biquad_lowpass(vclose, 2600.0, 0.7, SFX_SR)
    vclose = add_reverb_mono(vclose, 0.22, SFX_SR)
    emit('sfx/assets/vault_close.wav', remove_dc_and_normalize_mono(vclose, 0.84))

    emit('sfx/assets/metal_purchase.wav', make_chord_sfx(0.42, [(0.0, 69, 0.46), (0.05, 76, 0.56)], bass_midi=45, reverb_wet=0.30, bright=0.72, peak=0.84))
    emit('sfx/assets/collectible_obtained.wav', make_chord_sfx(0.56, [(0.0, 62, 0.44), (0.06, 69, 0.50), (0.12, 76, 0.54), (0.19, 78, 0.60)], bass_midi=50, reverb_wet=0.34, bright=0.70, peak=0.84))

    # --- Progression & Events SFX ---
    emit('sfx/progression/rank_up.wav', make_chord_sfx(0.84, [(0.0, 60, 0.44), (0.07, 67, 0.48), (0.14, 74, 0.52), (0.22, 76, 0.58), (0.31, 79, 0.64)], bass_midi=36, reverb_wet=0.38, air_hz=3400.0, bright=0.70, peak=0.90))
    emit('sfx/progression/achievement_unlocked.wav', make_chord_sfx(0.62, [(0.0, 65, 0.44), (0.065, 72, 0.50), (0.13, 76, 0.56), (0.20, 81, 0.62)], bass_midi=41, reverb_wet=0.34, bright=0.68, peak=0.86))
    emit('sfx/progression/milestone_completed.wav', make_chord_sfx(0.52, [(0.0, 67, 0.44), (0.06, 71, 0.48), (0.12, 74, 0.54), (0.18, 79, 0.60)], bass_midi=43, reverb_wet=0.28, bright=0.64, peak=0.84))
    emit('sfx/progression/news_received.wav', make_chord_sfx(0.32, [(0.0, 76, 0.42), (0.10, 76, 0.48)], reverb_wet=0.22, air_hz=2100.0, bright=0.45, peak=0.76))

    # crisis_warning (damped obsidian tritone tension, calm executive alert)
    emit('sfx/progression/crisis_warning.wav', make_chord_sfx(0.46, [(0.0, 58, 0.52), (0.11, 52, 0.55)], bass_midi=40, reverb_wet=0.24, bright=0.38, peak=0.82))
    emit('sfx/progression/crisis_resolved.wav', make_chord_sfx(0.48, [(0.0, 52, 0.42), (0.06, 59, 0.48), (0.12, 66, 0.54), (0.19, 71, 0.60)], bass_midi=40, reverb_wet=0.28, bright=0.62, peak=0.84))

    return results


def generate_brand_intro() -> tuple[str, float, float]:
    """
    Wildmind Games corporate sonic signature (~1.35s stereo, 44.1kHz):
    Soft obsidian pad bloom -> deep controlled sub impact -> minimal 3-note geometric interval -> clean tail.
    """
    dur_s = 1.38
    n = int(dur_s * SFX_SR)
    left = [0.0] * n
    right = [0.0] * n

    # Gentle atmospheric rise
    for i in range(n):
        t = i / SFX_SR
        pad_env = smooth_adsr(t, dur_s, 0.14, 0.38, 0.35, 0.55)
        f1 = midi_to_hz(50)  # D3
        f2 = midi_to_hz(57)  # A3
        w_l = 0.22 * math.sin(TWO_PI * f1 * t) + 0.16 * math.sin(TWO_PI * (f2 * 1.003) * t)
        w_r = 0.22 * math.sin(TWO_PI * (f1 * 0.997) * t) + 0.16 * math.sin(TWO_PI * f2 * t)
        left[i] += w_l * pad_env
        right[i] += w_r * pad_env

    # Controlled deep impact at 0.22s
    sub = [0.0] * n
    synth_sub_thump(sub, 0.22, 0.52, 92.0, 36.7, 0.68, sr=SFX_SR)
    for i in range(n):
        left[i] += sub[i]
        right[i] += sub[i]

    # Signature 3-note crystalline minimalist interval (A3 -> E4 -> F#4) with subtle stereo image
    notes = [(0.16, 64.0, 0.42, 0.35), (0.34, 69.0, 0.50, 0.65), (0.54, 73.0, 0.54, 0.50)]
    for start_s, midi, amp, pan in notes:
        nbuf = [0.0] * n
        synth_fm_bell(nbuf, start_s, dur_s - start_s - 0.05, midi_to_hz(midi), amp, mod_ratio=2.0, mod_index=1.05, attack_s=0.014, bright=0.52, sr=SFX_SR)
        gl = math.cos(pan * math.pi * 0.5)
        gr = math.sin(pan * math.pi * 0.5)
        for i in range(n):
            left[i] += nbuf[i] * gl
            right[i] += nbuf[i] * gr

    left = biquad_lowpass(left, 6800.0, 0.707, SFX_SR)
    right = biquad_lowpass(right, 6800.0, 0.707, SFX_SR)
    left, right = add_reverb_stereo(left, right, 0.34, SFX_SR)

    # Clean edge fades + normalize
    fade_in = int(0.015 * SFX_SR)
    fade_out = int(0.18 * SFX_SR)
    for i in range(fade_in):
        w = i / fade_in
        left[i] *= w
        right[i] *= w
    for i in range(fade_out):
        w = i / fade_out
        left[-1 - i] *= w
        right[-1 - i] *= w
    pk = max(max(abs(s) for s in left), max(abs(s) for s in right), 1e-6)
    scale = 0.88 / pk
    left = [soft_clip(s * scale, 1.05) for s in left]
    right = [soft_clip(s * scale, 1.05) for s in right]

    actual_pk = write_stereo_wav('brand/wildmind_intro.wav', left, right, SFX_SR)
    return ('brand/wildmind_intro.wav', dur_s, actual_pk)


def synthesize_bgm_track(
    rel_path: str,
    bpm: float,
    chords_midi: list[list[float]],
    arpeggio_pattern: list[int],
    seed: int,
    bars: int = 10,
) -> tuple[str, float, float]:
    """
    Generates a seamless loopable ambient downtempo track at 22.05 kHz stereo:
    - Warm lush detuned pads (filtered low-pass)
    - Controlled deep sub bass root pulse
    - Minimalist soft Rhodes/felt arpeggio notes
    - Subtle brushed downtempo micro-groove
    - Wrap-added reverb tail so looping has zero discontinuity
    """
    sr = BGM_SR
    beats_per_bar = 4
    total_beats = bars * beats_per_bar
    beat_s = 60.0 / bpm
    loop_dur_s = total_beats * beat_s
    tail_s = 2.5
    n_loop = int(round(loop_dur_s * sr))
    n_total = n_loop + int(tail_s * sr)

    left = [0.0] * n_total
    right = [0.0] * n_total
    rng = random.Random(seed)

    bar_len_s = beats_per_bar * beat_s

    for bar_idx in range(bars):
        chord = chords_midi[bar_idx % len(chords_midi)]
        bar_start_s = bar_idx * bar_len_s
        bar_start_i = int(bar_start_s * sr)
        bar_n = int((bar_len_s + 0.6) * sr)

        # 1. Warm lush pad (low-passed softly)
        for voice_idx, note_midi in enumerate(chord):
            freq = midi_to_hz(note_midi)
            pan = 0.3 + 0.4 * ((voice_idx % 3) / 2.0)
            gl = math.cos(pan * math.pi * 0.5)
            gr = math.sin(pan * math.pi * 0.5)
            for k in range(bar_n):
                idx = bar_start_i + k
                if idx >= n_total:
                    break
                t = k / sr
                env = smooth_adsr(t, bar_len_s + 0.55, 0.55, 0.8, 0.72, 0.85)
                # Warm dual-detuned oscillator
                osc_l = 0.55 * math.sin(TWO_PI * freq * t) + 0.35 * math.sin(TWO_PI * (freq * 1.0025) * t) + 0.14 * math.sin(TWO_PI * (freq * 2.0) * t)
                osc_r = 0.55 * math.sin(TWO_PI * (freq * 0.9975) * t) + 0.35 * math.sin(TWO_PI * freq * t) + 0.14 * math.sin(TWO_PI * (freq * 2.0) * t)
                left[idx] += osc_l * env * 0.11 * gl
                right[idx] += osc_r * env * 0.11 * gr

        # 2. Controlled deep sub bass pulse (beat 0 and beat 2.5)
        bass_midi = chord[0] - 12.0
        if bass_midi < 31.0:
            bass_midi += 12.0
        bass_freq = midi_to_hz(bass_midi)
        for beat_off, dur_beats, amp in [(0.0, 2.2, 0.30), (2.5, 1.3, 0.22)]:
            bs = bar_start_s + beat_off * beat_s
            bd = dur_beats * beat_s
            si = int(bs * sr)
            ei = min(n_total, si + int(bd * sr))
            for idx in range(si, ei):
                t = (idx - si) / sr
                env = smooth_adsr(t, bd, 0.04, bd * 0.4, 0.55, bd * 0.45)
                val = (0.85 * math.sin(TWO_PI * bass_freq * t) + 0.15 * math.sin(TWO_PI * bass_freq * 2.0 * t)) * env * amp
                left[idx] += val
                right[idx] += val

        # 3. Sparse felt Rhodes melody / arpeggio notes
        for step_idx in range(8):
            if (step_idx + bar_idx) % 2 == 1 and rng.random() < 0.38:
                continue
            note_choice = chord[arpeggio_pattern[(bar_idx * 3 + step_idx) % len(arpeggio_pattern)] % len(chord)]
            note_midi = note_choice + (12.0 if step_idx % 4 == 2 else 0.0)
            ns = bar_start_s + step_idx * (beat_s * 0.5)
            nd = min(2.4, beat_s * 2.1)
            si = int(ns * sr)
            ei = min(n_total, si + int(nd * sr))
            freq = midi_to_hz(note_midi)
            pan = 0.25 + 0.5 * rng.random()
            gl = math.cos(pan * math.pi * 0.5)
            gr = math.sin(pan * math.pi * 0.5)
            for idx in range(si, ei):
                t = (idx - si) / sr
                env = smooth_adsr(t, nd, 0.012, nd * 0.45, 0.14, nd * 0.45)
                mod = math.sin(TWO_PI * (freq * 2.0) * t) * 0.55 * math.exp(-t * 5.0)
                val = math.sin(TWO_PI * freq * t + mod) * env * 0.16
                left[idx] += val * gl
                right[idx] += val * gr

        # 4. Ultra-subtle downtempo pulse on beat 0 & brushed tick on beat 2
        for b_off, is_kick in [(0.0, True), (2.0, False)]:
            ps = bar_start_s + b_off * beat_s
            if is_kick:
                sub_tmp = [0.0] * int(0.18 * sr)
                synth_sub_thump(sub_tmp, 0.0, 0.16, 78.0, 42.0, 0.26, sr=sr)
                si = int(ps * sr)
                for k, v in enumerate(sub_tmp):
                    if si + k < n_total:
                        left[si + k] += v
                        right[si + k] += v
            else:
                shk = synth_filtered_air(0.06, 2600.0, 2.2, 0.06, seed=seed + bar_idx * 17, attack_s=0.004, sr=sr)
                si = int(ps * sr)
                for k, v in enumerate(shk):
                    if si + k < n_total:
                        left[si + k] += v * 0.7
                        right[si + k] += v * 0.9

    # Warm LP polish & studio reverb
    left = biquad_lowpass(left, 5200.0, 0.707, sr)
    right = biquad_lowpass(right, 5200.0, 0.707, sr)
    left, right = add_reverb_stereo(left, right, 0.36, sr)

    # Fold reverb/pad tail into [0..tail) cleanly for a 100% seamless loop
    loop_l = left[:n_loop]
    loop_r = right[:n_loop]
    tail_len = min(n_loop // 2, n_total - n_loop)
    for i in range(tail_len):
        loop_l[i] += left[n_loop + i]
        loop_r[i] += right[n_loop + i]

    # Gentle normalization (BGM sits comfortably with room)
    pk = max(max(abs(s) for s in loop_l), max(abs(s) for s in loop_r), 1e-6)
    scale = 0.76 / pk
    loop_l = [soft_clip(s * scale, 1.05) for s in loop_l]
    loop_r = [soft_clip(s * scale, 1.05) for s in loop_r]

    actual_pk = write_stereo_wav(rel_path, loop_l, loop_r, sr)
    return (rel_path, n_loop / sr, actual_pk)


def generate_music_catalog() -> list[tuple[str, float, float]]:
    tracks = [
        # 1. Obsidian Horizon — 82 BPM, Dm9 -> Bbmaj7 -> Gm9 -> Asus4
        ('music/obsidian_horizon.wav', 82.0, [[50, 57, 60, 64, 65], [46, 53, 57, 60, 62], [43, 50, 53, 57, 58], [45, 52, 57, 62, 64]], [0, 2, 4, 3, 1, 2, 4, 3], 1001, 10),
        # 2. Midnight Capital — 86 BPM, Fm9 -> Dbmaj7 -> Bbm9 -> Csus4
        ('music/midnight_capital.wav', 86.0, [[53, 60, 63, 67, 68], [49, 56, 60, 63, 65], [46, 53, 56, 60, 61], [48, 55, 60, 65, 67]], [0, 1, 3, 4, 2, 3, 1, 4], 2002, 10),
        # 3. Glass Tower — 80 BPM, Cm9 -> Abmaj7 -> Fm9 -> G7sus4
        ('music/glass_tower.wav', 80.0, [[48, 55, 58, 62, 63], [44, 51, 55, 58, 60], [41, 48, 51, 55, 56], [43, 50, 53, 55, 60]], [0, 2, 3, 4, 1, 3, 2, 4], 3003, 10),
        # 4. Velvet Boardroom — 90 BPM, Am9 -> Fmaj9 -> Dm9 -> Em7
        ('music/velvet_boardroom.wav', 90.0, [[45, 52, 55, 59, 60], [41, 48, 52, 55, 57], [50, 57, 60, 64, 65], [40, 47, 50, 55, 59]], [0, 3, 1, 4, 2, 3, 4, 1], 4004, 11),
    ]
    out: list[tuple[str, float, float]] = []
    for rel, bpm, chords, arp, seed, bars in tracks:
        out.append(synthesize_bgm_track(rel, bpm, chords, arp, seed, bars=bars))
    return out


def main() -> None:
    print('Generating Capital Boss — Obsidian Audio System assets...')
    sfx_res = generate_sfx_catalog()
    brand_res = generate_brand_intro()
    bgm_res = generate_music_catalog()

    total_bytes = 0
    for rel, dur, pk in sfx_res + [brand_res] + bgm_res:
        fp = os.path.join(AUDIO_DIR, rel)
        sz = os.path.getsize(fp)
        total_bytes += sz
        print(f'  {rel:<42} {dur:6.2f}s  peak={pk:.3f}  {sz / 1024:8.1f} KB')
    print(f'Total generated audio assets: {len(sfx_res) + 1 + len(bgm_res)} files, {total_bytes / (1024 * 1024):.2f} MB')


if __name__ == '__main__':
    main()
