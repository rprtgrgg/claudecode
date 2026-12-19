"""Windows extended-length paths from the app must become valid paths (WinError 123 fix)."""
from engine import paths

ROOT = "\\\\?\\C:\\Users\\Test User\\AppData\\Local\\AI Video Editor\\assets"


def test_manifest_file_on_extended_windows_root():
    # The exact failing case: "\\?\...\assets" + "music/placeholder-upbeat.m4a".
    p = paths.join(ROOT, "music/placeholder-upbeat.m4a", windows=True)
    assert p == "C:\\Users\\Test User\\AppData\\Local\\AI Video Editor\\assets\\music\\placeholder-upbeat.m4a"
    assert "/" not in p and "?" not in p


def test_lut_and_nested_files():
    assert paths.join(ROOT, "luts/warm.cube", windows=True).endswith("\\assets\\luts\\warm.cube")


def test_plain_strips_prefix_and_fixes_separators():
    assert paths.plain("\\\\?\\C:\\a/b\\ffmpeg.exe", windows=True) == "C:\\a\\b\\ffmpeg.exe"
    assert paths.plain("//?/C:/a/b", windows=True) == "C:\\a\\b"
    assert paths.plain("\\\\?\\UNC\\server\\share\\x", windows=True) == "\\\\server\\share\\x"
    assert paths.plain("C:\\plain\\path", windows=True) == "C:\\plain\\path"
    assert paths.plain(None) is None and paths.plain("") == ""


def test_posix_unchanged():
    assert paths.join("/opt/app/assets", "music/a.m4a", windows=False) == "/opt/app/assets/music/a.m4a"


def test_every_bundled_asset_resolves(monkeypatch):
    from engine import assets
    import os
    data = assets.manifest()
    items = [i for g in ("luts", "music") for i in data[g] if i.get("file")]
    assert items
    for item in items:
        assert os.path.exists(item["path"]), item["path"]
        # and each would be valid under a Windows extended-length install folder
        win = paths.join(ROOT, item["file"], windows=True)
        assert "/" not in win and not win.startswith("\\\\?\\")


def test_old_project_music_path_is_repaired(tmp_path, monkeypatch):
    import json
    from engine import project
    monkeypatch.setattr(paths.os, "name", "nt")  # behave as on Windows
    f = tmp_path / "p.json"
    f.write_text(json.dumps({"music": {"path": ROOT + "\\music/placeholder-upbeat.m4a"},
                             "sources": [{"path": "\\\\?\\D:\\Test Footage\\clip.mp4"}]}))
    p = project.load(str(f))
    assert p["music"]["path"].endswith("\\assets\\music\\placeholder-upbeat.m4a")
    assert not p["music"]["path"].startswith("\\\\?\\")
    assert p["sources"][0]["path"] == "D:\\Test Footage\\clip.mp4"
