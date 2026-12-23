"""Motion graphics: placed from the transcript, drawn by libass on export (no Claude needed)."""

import subprocess

import numpy as np
import pytest

from conftest import make_clip, needs_ffmpeg
from engine import captions, ffmpeg, graphics, project as project_mod, render

LINES = [  # (start, text) said by a test presenter
    (0.5, "Hi, I'm Sam Tester from the Test Garden Club."),
    (4.0, "Here are 3 easy tips for happy test plants."),
    (8.0, "Step 1, water it twice a week."),
    (10.5, "Step 2, give it lots of bright light."),
    (14.0, "This is the best secret for test plants."),
    (18.0, "Thanks for watching!"),
]


def _transcript():
    segs = []
    for start, text in LINES:
        words, t = [], start
        for w in text.split():
            words.append({"start": round(t, 2), "end": round(t + 0.3, 2), "word": " " + w})
            t += 0.35
        segs.append({"start": start, "end": t, "text": text, "words": words})
    return segs


def _project(template="bold", **settings):
    return {
        "name": "Untitled edit",
        "sources": [{"id": "s", "path": "x.mp4", "name": "test-garden-tips.mp4"}],
        "settings": {**project_mod.DEFAULT_SETTINGS, "graphics": template, "width": 1280, "height": 720, **settings},
        "clips": [{"id": "c1", "sourceId": "s", "in": 0.0, "out": 21.0}],
        "analysis": {"s": {"transcript": _transcript()}},
    }


def test_plan_places_name_and_step_labels_and_pop_ups():
    items = graphics.plan(_project("bold"))
    lowers = [(i["text"], i.get("sub")) for i in items if i["type"] == "lower"]
    pops = [i["text"] for i in items if i["type"] == "pop"]
    assert lowers == [("Sam Tester", "From the Test Garden Club"), ("Step 1", "Water it twice a week"),
                      ("Step 2", "Give it lots of bright light")]
    assert "3" in pops and "BEST" in pops
    assert "1" not in pops and "2" not in pops  # step numbers are labels, not pop-ups
    assert all(i["clipId"] == "c1" for i in items)
    # Labels never overlap: each makes way for the next.
    lows = [i for i in items if i["type"] == "lower"]
    assert all(a["at"] + a["dur"] <= b["at"] for a, b in zip(lows, lows[1:]))


def test_clean_pops_numbers_only_and_film_places_nothing():
    pops = [i["text"] for i in graphics.plan(_project("clean")) if i["type"] == "pop"]
    assert pops == ["3"]
    assert graphics.plan(_project("film")) == []
    assert graphics.plan(_project("off")) == []
    assert graphics.template_for({"graphics": "auto", "stylePreset": "travel"}) == "film"
    assert graphics.template_for({"graphics": "auto", "stylePreset": None}) == "bold"


def test_items_follow_their_clip_when_the_timeline_is_reordered():
    proj = _project("bold")
    proj["clips"] = [{"id": "a", "sourceId": "s", "in": 0.0, "out": 7.0}, {"id": "b", "sourceId": "s", "in": 7.5, "out": 21.0}]
    proj["graphics"] = graphics.plan(proj)
    step1 = next(i for i in proj["graphics"] if i["text"] == "Step 1")
    assert step1["clipId"] == "b"
    before = next(i for i in graphics.resolve(proj) if i["text"] == "Step 1")["start"]
    proj["clips"].reverse()
    after = next(i for i in graphics.resolve(proj) if i["text"] == "Step 1")["start"]
    assert before == pytest.approx(7.0 + step1["at"]) and after == pytest.approx(step1["at"])


def test_each_look_draws_its_own_templates():
    bold = _project("bold")
    bold["graphics"] = graphics.plan(bold)
    ev = "\n".join(graphics.events(bold, 1280, 720, 21.0, "Test Garden Tips"))
    assert ",TitleBold," in ev and ",Lower," in ev and ",Pop," in ev and "THANKS FOR WATCHING" in ev
    assert "\\t(0,170,\\fscx112\\fscy112)" in ev  # the title pops in
    film = _project("film", titleSub="Sample Street", titleColor="#F2D21B")
    film["graphics"] = graphics.plan(bold)  # even if labels exist, the film look leaves them out
    ev = "\n".join(graphics.events(film, 1280, 720, 21.0, "Test Garden Tips"))
    assert ",TitleFilm," in ev and "TEST GARDEN TIPS" in ev and "Sample Street" in ev
    assert "\\1c&H001BD2F2&" in ev and "\\fsp" in ev  # yellow title, letter spacing opens up
    assert ",Lower," not in ev and ",Pop," not in ev
    assert graphics.video_filters(film["settings"], 1280, 720) == []  # no grain or bars unless asked
    vf = graphics.video_filters({**film["settings"], "letterbox": True, "grain": True}, 1280, 720)
    assert vf[0].startswith("noise=") and "drawbox" in vf[1] and "h=92" in vf[1]  # 2.39:1 bars
    assert not any("drawbox" in f for f in graphics.video_filters({**film["settings"], "letterbox": True, "width": 720, "height": 1280}, 720, 1280))


def _frame(path, t, w=320, h=180):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(t), "-i", path, "-frames:v", "1",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(int)


@pytest.fixture()
def grey(tmp_path):
    path = make_clip(str(tmp_path / "test-garden-tips.mp4"), 21.0, ["gray"], [(0.0, 21.0)])
    return {"id": "s", "path": path, "name": "test-garden-tips.mp4", **ffmpeg.probe(path)}


@needs_ffmpeg
@pytest.mark.skipif(captions.find_font() is None, reason="no bold system font")
def test_bold_export_shows_the_title_label_pop_and_end_card(grey, tmp_path):
    proj = {**_project("bold", width=320, height=180, captions=False, levelAudio=False, zoom="off"), "sources": [grey], "music": None}
    proj["graphics"] = graphics.plan(proj)
    out = str(tmp_path / "bold.mp4")
    render.render(proj, out, quality="high")

    def gold(f):  # pixels close to #FFD700
        return int(((f[..., 0] > 200) & (f[..., 1] > 170) & (f[..., 2] < 90)).sum())
    assert gold(_frame(out, 1.0)) > 300            # title on its gold box
    lab = next(i for i in graphics.resolve(proj) if i["text"] == "Step 1")
    assert gold(_frame(out, lab["start"] + 1.0)) > 100   # label box
    assert gold(_frame(out, 6.0)) < 20             # nothing on screen between graphics
    assert gold(_frame(out, 20.0)) > 300           # end card


@needs_ffmpeg
@pytest.mark.skipif(captions.find_font() is None, reason="no bold system font")
def test_film_export_has_letterbox_bars_and_a_title(grey, tmp_path):
    proj = {**_project("film", width=320, height=180, captions=False, levelAudio=False, zoom="off",
                       letterbox=True, grain=True), "sources": [grey], "music": None}
    out = str(tmp_path / "film.mp4")
    render.render(proj, out, quality="high")
    f = _frame(out, 2.5)
    bar = graphics.letterbox_bar(320, 180)
    assert f[: bar - 2].max() < 40 and f[-(bar - 2):].max() < 40   # black bars top and bottom
    middle = f[bar + 4: -bar - 4]
    assert 90 < np.median(middle) < 160                             # the grey picture between them
    assert (middle.min(axis=2) > 200).sum() > 40                    # white serif title
