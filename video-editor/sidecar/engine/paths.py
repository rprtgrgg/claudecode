"""Path clean-up for paths handed to the engine by the desktop app.

On Windows the app's install folder can arrive in the extended-length form
"\\\\?\\C:\\...". Windows does not normalise such paths, so joining a manifest entry
like "music/track.m4a" onto one gives an invalid path (WinError 123), and FFmpeg
filter arguments cannot take them either. plain() turns them into ordinary paths
with the platform's separators.
"""
from __future__ import annotations

import ntpath
import os
import posixpath


def plain(path: str | None, windows: bool | None = None) -> str | None:
    """Strip a Windows extended-length prefix and normalise separators."""
    if not path:
        return path
    win = os.name == "nt" if windows is None else windows
    p = str(path)
    if win:
        if p.startswith(("\\\\?\\UNC\\", "//?/UNC/")):
            p = "\\\\" + p[8:]
        elif p.startswith(("\\\\?\\", "//?/")):
            p = p[4:]
        return ntpath.normpath(p)
    return posixpath.normpath(p)


def join(root: str, relative: str, windows: bool | None = None) -> str:
    """Join a manifest-style relative path ("music/a.m4a") onto root, platform-correct."""
    win = os.name == "nt" if windows is None else windows
    mod = ntpath if win else posixpath
    return plain(mod.join(plain(root, win), *relative.replace("\\", "/").split("/")), win)
