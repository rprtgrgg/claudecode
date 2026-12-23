import numpy as np

from engine import silence


def test_frame_levels_normalised():
    sr, fps = 1000, 10
    samples = np.zeros(sr * 2, dtype=np.float32)
    samples[500:700] = 0.5
    levels = silence.frame_levels(samples, sr, fps)
    assert levels.shape == (20,)
    assert levels.max() == 1.0
    assert levels[0] == 0.0 and levels[5] == 1.0


def test_keep_ranges_applies_margin_and_minimums():
    fps = 10.0
    levels = np.zeros(100)
    levels[20:40] = 1.0  # 2.0-4.0 s loud
    levels[41:43] = 1.0  # tiny gap (0.1 s) should be bridged by min_cut
    levels[80] = 1.0  # 0.1 s blip shorter than min_clip=0.2 should be dropped
    ranges = silence.keep_ranges(levels, fps, threshold=0.5, margin=0.2, min_clip=0.2, min_cut=0.2, total=10.0)
    assert ranges == [(1.8, 4.5)]


def test_keep_ranges_silent_file():
    assert silence.keep_ranges(np.zeros(50), 10.0) == []
