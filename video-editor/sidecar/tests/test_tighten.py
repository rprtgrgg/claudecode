"""Tighter speech: pauses, fillers and doubled words are cut between words, never through one."""
from engine import tighten


def W(*items):
    return [{"word": w, "start": a, "end": b} for w, a, b in items]


def covered(parts):
    return round(sum(b - a for a, b in parts), 3)


def test_long_pause_inside_a_sentence_is_cut():
    words = W(("Step", 0.0, 0.3), ("one", 0.35, 0.6), ("water", 1.8, 2.1), ("the", 2.15, 2.25), ("plant.", 2.3, 2.7))
    parts = tighten.parts(0.0, 2.8, words, "natural")
    assert parts == [(0.0, 0.7), (1.74, 2.8)]
    for w in words:  # every word is still played in full
        assert any(a <= w["start"] and w["end"] <= b for a, b in parts)


def test_short_pauses_are_kept_in_natural_but_cut_in_tight():
    words = W(("Hello", 0.0, 0.4), ("test", 0.75, 1.0), ("presenter", 1.05, 1.6))
    assert tighten.parts(0.0, 1.7, words, "natural") == [(0.0, 1.7)]
    tight = tighten.parts(0.0, 1.7, words, "tight")
    assert len(tight) == 2 and covered(tight) < 1.7


def test_filler_words_are_removed():
    words = W(("So", 0.0, 0.3), ("um", 0.5, 0.8), ("the", 0.95, 1.1), ("trick", 1.15, 1.5))
    parts = tighten.parts(0.0, 1.6, words, "natural")
    assert parts == [(0.0, 0.4), (0.89, 1.6)]
    assert not any(a < 0.65 < b for a, b in parts)  # "um" is gone


def test_doubled_word_keeps_the_second():
    words = W(("I", 0.0, 0.2), ("the", 0.3, 0.5), ("the", 0.8, 1.0), ("plant", 1.05, 1.5))
    parts = tighten.parts(0.0, 1.6, words, "natural")
    assert parts == [(0.0, 0.3), (0.74, 1.6)]


def test_head_and_tail_hesitation_trimmed():
    words = W(("Okay", 1.0, 1.4), ("let's", 1.45, 1.7), ("go", 1.75, 2.0))
    assert tighten.parts(0.0, 3.5, words, "natural") == [(0.94, 2.1)]


def test_off_and_no_words_leave_the_range_alone():
    words = W(("a", 0.0, 0.2), ("b", 2.0, 2.2))
    assert tighten.parts(0.0, 3.0, words, "off") == [(0.0, 3.0)]
    assert tighten.parts(0.0, 3.0, [], "tight") == [(0.0, 3.0)]


def test_no_tiny_pieces():
    words = W(("a", 0.0, 0.1), ("b", 0.9, 1.0), ("c", 1.05, 1.1), ("d", 2.0, 2.3))
    for a, b in tighten.parts(0.0, 2.4, words, "tight"):
        assert b - a >= tighten.MIN_PART - 1e-9


def test_a_first_word_stretched_into_the_pause_is_still_kept():
    # Whisper timed "Why" from inside the silence before it; the clip starts where it is spoken.
    tr = [{"start": 29.9, "end": 32.6, "text": "Why do test plants die?", "words": [
        {"start": 29.92, "end": 30.74, "word": " Why"}, {"start": 30.74, "end": 30.94, "word": " do"},
        {"start": 30.94, "end": 31.6, "word": " test"}, {"start": 31.6, "end": 32.1, "word": " plants"},
        {"start": 32.1, "end": 32.56, "word": " die?"}]}]
    words = tighten.words_in(tr, 30.4, 32.8)
    assert words[0]["word"] == " Why"
    assert tighten.parts(30.4, 32.8, words, "tight")[0][0] == 30.4  # head not trimmed into "Why"


def test_removed_counts_fillers_repeats_and_pauses():
    ws = [{"start": 0.0, "end": 0.3, "word": " So"}, {"start": 0.4, "end": 0.6, "word": " um"},
          {"start": 0.7, "end": 1.0, "word": " the"}, {"start": 1.0, "end": 1.2, "word": " the"},
          {"start": 1.3, "end": 1.6, "word": " plant"}, {"start": 2.8, "end": 3.1, "word": " grows."}]
    kept = tighten.parts(0, 3.2, ws, "tight")
    assert tighten.removed(ws, kept) == {"fillers": 1, "repeats": 1, "pauses": 1}
