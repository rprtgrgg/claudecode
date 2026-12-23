"""AI video editor analysis/render engine (runs as a sidecar process of the desktop app).

Talks to the desktop shell with JSON lines on stdout (see engine/events.py).
"""

import os
import sys

__version__ = "0.1.0"

# Shims for packages we deliberately do not ship (see shims/README.md). Appended, not
# prepended, so a real package installed by a developer still takes precedence.
_SHIMS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shims")
if os.path.isdir(_SHIMS) and _SHIMS not in sys.path:
    sys.path.append(_SHIMS)
