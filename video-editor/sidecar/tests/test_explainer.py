"""The Explainer look: phrase captions with a boxed key word, the clip on a floating card,
a step counter and a checklist end card. Made offline from the transcript."""

import numpy as np
import pytest

from conftest import make_clip, needs_ffmpeg
from engine import captions, explainer, ffmpeg, graphics, render
from test_graphics import _frame, _project


def _explainer_project(**settings):
    proj = _project("explainer", **settings)
    proj["graphics"] = graphics.plan(proj)
    return proj


def test_phrases_are_short_and_pick_a_key_word():
    words = captions.timeline_words(_explainer_project())
    ph = explainer.phrases(words)
    assert all(1 <= len(p["words"]) <= 3 for p in ph)
    assert all(a["end"] <= b["start"] + 1e-6 for a, b in zip(ph, ph[1:]))  # never two at once
    keys = {p["words"][p["key"]].strip(".,!") for p in ph if p["key"] is not None}
    assert "3" in keys and "best" in keys          # numbers and strong words win
    assert not keys & {"the", "it", "a", "for"}     # never a filler word


def test_steps_give_a_counter_and_a_checklist():
    proj = _explainer_project()
    labels = [i["text"] for i in proj["graphics"]]
    assert labels == ["Step 1", "Step 2"]           # no name label or pop-ups in this look
    c = explainer.counts(proj, "Test Garden Tips", 21.0)
    assert c["counter"] == 2 and c["checklist"] == 2 and c["hook"] and c["endCard"]
    items = explainer.checklist(proj, [])
    assert items == ["Water it twice a week", "Give it lots of bright light"]
    ev = "\n".join(graphics.events(proj, 1080, 1920, 21.0, "Test Garden Tips"))
    assert "}1{\\1c" in ev and "}2{\\1c" in ev      # "1/2" then "2/2"
    assert ev.count("Water it twice a week") == 2   # grey, then white once ticked
    assert explainer.GREEN in ev                    # the ticks
    assert explainer.BLUE in ev                     # selection boxes
    assert "Test Garden" in ev                      # the opening line


def test_without_steps_the_checklist_uses_key_words():
    proj = _explainer_project()
    proj["analysis"]["s"]["transcript"] = [s for s in proj["analysis"]["s"]["transcript"] if "Step" not in s["text"]]
    proj["graphics"] = graphics.plan(proj)
    assert explainer.counts(proj, "", 21.0)["counter"] == 0
    items = explainer.checklist(proj, explainer.phrases(captions.timeline_words(proj)))
    assert items == ["Here are 3 easy tips for happy test plants", "This is the best secret for test plants"]


def test_text_width_tracks_the_font():
    # Arial/Liberation Sans metrics: "W" is wider than "i"; bold is wider than regular.
    assert explainer.text_width("W", 100) > 3 * explainer.text_width("i", 100)
    assert explainer.text_width("water", 100, bold=True) > explainer.text_width("water", 100)


def test_card_shape_fills_the_space():
    proj = _explainer_project(width=1080, height=1920)
    proj["sources"][0].update(width=1920, height=1080)
    geo = explainer.card_geometry(proj, 1080, 1920)
    cw, ch = geo["card"]
    assert 0.79 < cw / ch < 1.26                     # a wide clip is cropped to a card shape
    assert cw > 1080 * 0.8
    assert geo["canvas"][0] > cw and geo["canvas"][1] > ch   # room to tilt


@pytest.fixture()
def grey(tmp_path):
    path = make_clip(str(tmp_path / "test-garden-tips.mp4"), 21.0, ["gray"], [(0.0, 21.0)])
    return {"id": "s", "path": path, "name": "test-garden-tips.mp4", **ffmpeg.probe(path)}


@needs_ffmpeg
@pytest.mark.skipif(captions.find_font() is None, reason="no bold system font")
def test_explainer_export_floats_the_clip_on_a_dark_canvas(grey, tmp_path):
    proj = {**_explainer_project(width=180, height=320, levelAudio=False, zoom="off"), "sources": [grey], "music": None}
    out = str(tmp_path / "explainer.mp4")
    render.render(proj, out, quality="high")
    f = _frame(out, 6.0, 180, 320)
    corner = f[:20, :20]
    assert corner.max() < 45                                 # dark canvas
    lay = explainer.layout(180, 320)
    _, y0, _, y1 = lay["box"]
    middle = f[int((y0 + y1) / 2) - 5:int((y0 + y1) / 2) + 5, 80:100]
    assert 90 < np.median(middle) < 160                      # the grey clip on its card
    blue = (f[..., 2] > 180) & (f[..., 0] < 120)             # selection box / counter dots
    assert blue[: int(y0)].sum() > 3
    end = _frame(out, 20.5, 180, 320)
    green = (end[..., 1] > 150) & (end[..., 0] < 100) & (end[..., 2] < 140)
    assert green.sum() > 10                                  # ticked checklist
    hook = _frame(out, 1.2, 180, 320)
    assert np.median(hook[int((y0 + y1) / 2) - 5:int((y0 + y1) / 2) + 5, 80:100]) < 80   # card not in yet


def test_name_labels_from_another_look_are_not_counted_as_steps():
    proj = _project("bold")
    proj["graphics"] = graphics.plan(proj)       # planned for Bold: has a "Sam Tester" name label
    proj["settings"]["graphics"] = "explainer"   # then the user switches look
    assert [s["text"] for s in explainer.steps(proj)] == ["Step 1", "Step 2"]
