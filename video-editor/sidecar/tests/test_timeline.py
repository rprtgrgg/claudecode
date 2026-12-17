from engine import beats, timeline


def test_tile_repeats_loop():
    assert beats.tile([0.0, 0.5], 1.0, 2.2) == [0.0, 0.5, 1.0, 1.5, 2.0, 2.5]


def test_beat_sync_snaps_cut_points_within_tolerance():
    sources = {"s": {"duration": 100.0}}
    clips = [
        {"id": "a", "sourceId": "s", "in": 10.0, "out": 11.9},  # ends at 1.9 -> beat 2.0
        {"id": "b", "sourceId": "s", "in": 20.0, "out": 23.0},  # ends at 5.0 (after a) -> beat 5.0
        {"id": "c", "sourceId": "s", "in": 30.0, "out": 31.5},  # ends at 6.5 -> no beat within 0.35 of 6.5? beats at 6.0/7.0
    ]
    out = timeline.beat_sync(clips, sources, [float(b) for b in range(0, 20)], offset=0.0, tolerance=0.35)
    assert out[0]["out"] == 12.0
    assert round(out[1]["out"] - out[1]["in"], 3) == 3.0
    assert out[2]["out"] == 31.5  # untouched: nearest beat is 0.5 s away


def test_beat_sync_respects_source_end_and_min_clip():
    sources = {"s": {"duration": 1.0}}
    # Nearest beat would need out=1.2, past the end of the file: clamp to the end.
    out = timeline.beat_sync([{"id": "a", "sourceId": "s", "in": 0.2, "out": 0.9}], sources, [1.2], tolerance=0.5)
    assert out[0]["out"] == 1.0
    # Snapping would shrink the clip below MIN_CLIP: leave it alone.
    out = timeline.beat_sync([{"id": "a", "sourceId": "s", "in": 0.0, "out": 0.7}], sources, [0.4], tolerance=0.5)
    assert out[0]["out"] == 0.7
