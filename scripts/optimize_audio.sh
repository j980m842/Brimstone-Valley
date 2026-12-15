#!/bin/bash
# Makes the smaller MP3s the game ships from the originals.
#
# Originals live in art-source/sounds/ (kept for editing, never shipped).
# This writes src/public/images/sounds/<same name>.mp3, so no code changes.
# Run it again after adding or changing sounds:  bash scripts/optimize_audio.sh
# Needs ffmpeg (brew install ffmpeg).
#
#   music (files over 1 MB)  stereo, about 112 kbps
#   sound effects            stereo, about 96 kbps
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/art-source/sounds"
OUT="$ROOT/src/public/images/sounds"
mkdir -p "$OUT"
before=0; after=0
for f in "$SRC"/*.mp3; do
  name="$(basename "$f")"
  size=$(stat -f%z "$f" 2>/dev/null || stat -c%s "$f")
  if [ "$size" -gt 1000000 ]; then q=6; else q=7; fi   # LAME VBR quality: 6 ~ 115 kbps, 7 ~ 100 kbps
  ffmpeg -nostdin -loglevel error -y -i "$f" -map_metadata -1 -map 0:a -c:a libmp3lame -q:a "$q" -ar 44100 "$OUT/$name"
  new=$(stat -f%z "$OUT/$name" 2>/dev/null || stat -c%s "$OUT/$name")
  # Keep the original if re-encoding didn't make it smaller.
  if [ "$new" -ge "$size" ]; then cp "$f" "$OUT/$name"; new=$size; fi
  before=$((before + size)); after=$((after + new))
done
echo "$((before / 1000000)) MB of originals -> $((after / 1000000)) MB shipped"
