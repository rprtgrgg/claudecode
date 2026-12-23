import json
import types

import numpy as np
import pytest

from engine import candidates, picker


def _cands():
    src = {"id": "s1", "name": "talk.mp4"}
    transcript = [
        {"start": 0.5, "end": 3.0, "text": "Hello and welcome."},
        {"start": 3.2, "end": 9.0, "text": "Today we build an editor."},
        {"start": 20.0, "end": 24.0, "text": "Thanks for watching."},
    ]
    levels = np.full(30 * 30, 0.5)
    return candidates.build(src, [(0.3, 9.2), (19.8, 24.3)], [5.0], transcript, levels, 30.0)


def test_candidates_split_at_shot_cuts():
    c = _cands()
    assert [(x["start"], x["end"]) for x in c] == [(0.3, 5.0), (5.0, 9.2), (19.8, 24.3)]
    assert c[0]["text"] == "Hello and welcome."
    assert c[2]["shot"] == 2


def test_long_segments_split_at_sentence_ends():
    src = {"id": "s1", "name": "x"}
    tr = [{"start": i * 4.0, "end": i * 4.0 + 3.9, "text": f"s{i}"} for i in range(10)]
    out = candidates.build(src, [(0.0, 40.0)], [], tr, None, 30.0)
    assert all(c["duration"] <= candidates.MAX_LEN for c in out)
    assert abs(sum(c["duration"] for c in out) - 40.0) < 1e-6


def test_heuristic_respects_target_and_source_order():
    result = picker.pick_heuristic(_cands(), target=9.0)
    assert result["picker"] == "heuristic"
    ids = [c["id"] for c in result["clips"]]
    assert ids == sorted(ids)


def test_validate_drops_unknown_and_duplicate_ids():
    data = {"title": "t", "notes": "n", "clips": [
        {"id": "s1-000", "reason": "hook"}, {"id": "nope", "reason": "x"}, {"id": "s1-000", "reason": "dup"},
        {"id": "s1-002", "reason": "ending"},
    ]}
    out = picker._validate(data, _cands(), target=60, picker="claude")
    assert [c["id"] for c in out["clips"]] == ["s1-000", "s1-002"]


def test_pick_with_claude_uses_structured_output(monkeypatch):
    sent = {}

    class FakeMessages:
        def create(self, **kwargs):
            sent.update(kwargs)
            text = json.dumps({"title": "Build", "notes": "ok", "clips": [
                {"id": "s1-002", "reason": "strong ending first"}, {"id": "s1-000", "reason": "intro"}]})
            return types.SimpleNamespace(
                stop_reason="end_turn", model="claude-opus-5-5",
                content=[types.SimpleNamespace(type="text", text=text)],
            )

    fake_client = types.SimpleNamespace(beta=types.SimpleNamespace(messages=FakeMessages()))
    import anthropic
    monkeypatch.setattr(anthropic, "Anthropic", lambda: fake_client)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    out = picker.pick(_cands(), 60, "fun", use_claude=True)
    assert out["picker"] == "claude"
    assert [c["id"] for c in out["clips"]] == ["s1-002", "s1-000"]  # Claude's order is kept
    assert sent["output_config"]["format"]["type"] == "json_schema"
    assert sent["fallbacks"] == "default"
    assert "Hello and welcome." in sent["messages"][0]["content"]


def test_pick_falls_back_when_claude_fails(monkeypatch):
    import anthropic

    def boom():
        raise RuntimeError("network down")

    monkeypatch.setattr(anthropic, "Anthropic", boom)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    out = picker.pick(_cands(), 9, "", use_claude=True)
    assert out["picker"] == "heuristic"


def test_pick_with_no_candidates_errors():
    with pytest.raises(RuntimeError):
        picker.pick([], 10, "", use_claude=False)
