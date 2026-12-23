"""Caption language setting and the user's caption corrections."""

from engine import captions, transcribe


def _project(fixes=None):
    words = [{"start": 0.5, "end": 0.8, "word": " Hindi"}, {"start": 0.9, "end": 1.2, "word": " ako"},
             {"start": 1.3, "end": 1.7, "word": " madeles"}, {"start": 1.8, "end": 2.4, "word": " conflict"}]
    p = {"clips": [{"id": "c1", "sourceId": "s1", "in": 0.0, "out": 3.0}],
         "analysis": {"s1": {"transcript": [{"start": 0.5, "end": 2.4, "text": "", "words": words}]}}}
    if fixes is not None:
        p["wordFixes"] = fixes
    return p


def test_corrected_word_is_used_and_empty_correction_removes_it():
    assert [w["word"] for w in captions.timeline_words(_project())] == ["Hindi", "ako", "madeles", "conflict"]
    fixes = {captions.fix_key("s1", 1.3): "madalas", captions.fix_key("s1", 0.9): ""}
    assert captions.fix_key("s1", 1.3) == "s1|1.300"
    assert [w["word"] for w in captions.timeline_words(_project(fixes))] == ["Hindi", "madalas", "conflict"]


def test_caption_language_setting():
    assert transcribe.speech_language("auto") == (None, None)
    assert transcribe.speech_language(None, "en") == ("en", None)
    assert transcribe.speech_language("en")[0] == "en"
    assert transcribe.speech_language("tl")[0] == "tl"
    lang, _prompt = transcribe.speech_language("taglish")
    assert lang == "tl"  # decoding as Tagalog keeps English words in English
    assert transcribe.speech_language("klingon") == (None, None)


def test_older_projects_move_to_the_accurate_model(tmp_path):
    import json
    from engine import project
    old = tmp_path / "old.json"
    old.write_text(json.dumps({"settings": {"whisperModel": "base"}}))
    assert project.load(str(old))["settings"]["whisperModel"] == transcribe.DEFAULT_MODEL
    chosen = tmp_path / "chosen.json"
    chosen.write_text(json.dumps({"settings": {"whisperModel": "base", "captionLanguage": "en"}}))
    assert project.load(str(chosen))["settings"]["whisperModel"] == "base"  # picked in this build: kept
    assert project.DEFAULT_SETTINGS["whisperModel"] == transcribe.DEFAULT_MODEL


def test_mixed_speech_taken_for_a_neighbour_language_is_read_as_tagalog():
    class Info:
        def __init__(self, lang, probs):
            self.language, self.all_language_probs = lang, probs
    assert transcribe.taglish_guess(Info("ms", [("ms", 0.5), ("tl", 0.3), ("en", 0.2)]))
    assert not transcribe.taglish_guess(Info("es", [("es", 0.95), ("tl", 0.01)]))
    assert transcribe.taglish_guess(Info("en", [("en", 0.6), ("tl", 0.4)]))  # English-heavy Taglish
    assert not transcribe.taglish_guess(Info("en", [("en", 0.97), ("tl", 0.01)]))  # plain English
