"""The offline picker reads the transcript like an editor (no Claude key needed)."""

from engine import picker, story, styles


def _c(i, text, start=None, dur=2.0, shot=0, speech=0.9, loud=0.5, src="s"):
    start = i * 4.0 if start is None else start
    return {"id": f"c{i}", "sourceId": src, "sourceName": "test-footage.mp4", "start": start,
            "end": start + dur, "duration": dur, "shot": shot, "speechRatio": speech,
            "loudness": loud, "text": text}


def _ids(result):
    return [c["id"] for c in result["clips"]]


def test_quality_prefers_clean_complete_lines():
    clean = _c(0, "First, water the test plant every morning.")
    messy = _c(1, "so um, like, water the uh")
    restart = _c(2, "Sorry, let me start again.")
    assert story.quality(clean) > 0.8
    assert story.quality(messy) < 0.4
    assert story.quality(restart) < 0.3
    assert story.quality(_c(3, "", speech=0.0)) == 0.5  # b-roll is neutral


def test_repeated_takes_keep_the_best_and_drop_false_starts():
    cands = [
        _c(0, "Hello, I'm the test presenter."),
        _c(1, "Today we repot the um, the uh"),                        # false start
        _c(2, "Today we repot the test plant into a bigger pot."),     # the full take
        _c(3, "Water it, um, gently, uh, after repotting it."),        # flubbed take
        _c(4, "Water it gently after repotting it."),                  # clean retake
    ]
    dropped, best = story.repeated_takes(cands)
    assert set(dropped) == {"c1", "c3"}
    assert best == {"c2", "c4"}


def test_offline_picker_never_uses_two_takes_of_the_same_line():
    cands = [
        _c(0, "Hello, I'm the test presenter."),
        _c(1, "The test plant needs light, um, uh, light every day."),
        _c(2, "The test plant needs light every day."),
        _c(3, "Sorry, let me start again."),
        _c(4, "Keep the soil damp but never soggy."),
        _c(5, "Thanks for watching this test video!"),
    ]
    out = picker.pick_heuristic(cands, 60.0, styles.picking("tutorial"))
    assert _ids(out) == ["c0", "c2", "c4", "c5"]
    reasons = {c["id"]: c["reason"] for c in out["clips"]}
    assert reasons["c2"] == "Best take of a repeated line"
    assert reasons["c5"] == "Natural ending"
    assert "left out 2" in out["notes"] and "No Claude key needed" in out["notes"]


def test_a_sentence_split_across_two_pieces_is_kept_whole():
    cands = [
        _c(0, "Here is the test garden.", start=0.0),
        _c(1, "The most important thing about watering", start=4.0, dur=2.0),
        _c(2, "is to do it early in the morning.", start=6.2, dur=2.0),   # same sentence, after a pause
        _c(3, "That keeps the roots cool.", start=10.0),
    ]
    units = story.units(cands)
    assert [[c["id"] for c in u] for u in units] == [["c0"], ["c1", "c2"], ["c3"]]
    # Room for two clips: never half a sentence.
    out = picker.pick_heuristic(cands, 4.0, styles.picking("tutorial"))
    ids = _ids(out)
    assert ("c1" in ids) == ("c2" in ids)


def test_hook_styles_open_on_the_strongest_line_and_end_on_the_sign_off():
    cands = [
        _c(0, "Okay so hi, um, hello."),
        _c(1, "Today we visit the test market on Sample Street."),
        _c(2, "Why do 3 out of 4 test plants die?", start=8.0),
        _c(6, "You water them wrong!", start=10.3),                 # the answer, right after

        _c(3, "Thanks for watching, see you next time."),
        _c(4, "We buy some test seeds and soil."),
    ]
    out = picker.pick_heuristic(cands, 60.0, styles.picking("vlog"))  # chronological + cold open
    ids = _ids(out)
    assert ids[:2] == ["c2", "c6"] and ids[-1] == "c3"  # the question keeps its answer
    assert ids[2:-1] == ["c1", "c4"]  # the rest stays in filmed order
    assert "c0" not in ids             # throat-clearing is cut
    assert out["clips"][0]["reason"] == "Strong opening line"


def test_tutorial_is_never_reordered_except_for_the_sign_off():
    cands = [
        _c(0, "Step one: fill the test pot with soil."),
        _c(1, "Thanks for watching!"),
        _c(2, "Why does this matter? Because roots need air!"),
        _c(3, "Step two: plant the test seed."),
    ]
    out = picker.pick_heuristic(cands, 60.0, styles.picking("tutorial"))
    assert _ids(out) == ["c0", "c2", "c3", "c1"]


def test_run_on_speech_is_not_glued_into_one_huge_unit():
    # Speech with no full stops (common in transcripts) still gives pieces that fit an edit.
    cands = [{"id": f"r{i}", "sourceId": "s", "start": i * 3.0, "end": i * 3.0 + 2.8, "duration": 2.8,
              "text": "and then we went to the test garden", "speechRatio": 1.0} for i in range(6)]
    groups = story.units(cands)
    assert len(groups) > 1
    assert all(g[-1]["end"] - g[0]["start"] <= story.MAX_UNIT for g in groups)
