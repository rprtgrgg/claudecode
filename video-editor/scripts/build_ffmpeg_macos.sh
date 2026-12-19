#!/usr/bin/env bash
# Build an LGPL-only FFmpeg + ffprobe for macOS (Apple Silicon or Intel, whichever runs this).
# Uses Apple's VideoToolbox/AudioToolbox for H.264/HEVC/AAC hardware encoding, so no GPL
# encoders (x264/x265) are needed. Output: ./ffmpeg-macos-out/{ffmpeg,ffprobe}
# Then:  python3 scripts/fetch_ffmpeg.py --from ffmpeg-macos-out
set -euo pipefail

VERSION="${FFMPEG_VERSION:-8.0}"
OUT="$(pwd)/ffmpeg-macos-out"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

curl -fsSL "https://ffmpeg.org/releases/ffmpeg-${VERSION}.tar.xz" -o "$WORK/ffmpeg.tar.xz"
tar -xf "$WORK/ffmpeg.tar.xz" -C "$WORK"
cd "$WORK/ffmpeg-${VERSION}"

# No --enable-gpl, no --enable-nonfree: the result is LGPL-2.1-or-later.
./configure \
  --prefix="$WORK/install" \
  --disable-debug --disable-doc --disable-ffplay \
  --disable-autodetect \
  --enable-videotoolbox --enable-audiotoolbox \
  --disable-indevs --disable-outdevs \
  --enable-zlib \
  --extra-ldflags="-mmacosx-version-min=11.0" --extra-cflags="-mmacosx-version-min=11.0"
make -j"$(sysctl -n hw.ncpu)"
make install

mkdir -p "$OUT"
cp "$WORK/install/bin/ffmpeg" "$WORK/install/bin/ffprobe" "$OUT/"
"$OUT/ffmpeg" -hide_banner -version | head -3
echo "Built LGPL FFmpeg in $OUT"
