#!/bin/sh
# Runs the real pipeline over each rebuilt song, one at a time (they are CPU bound, so
# running them together would only make each slower and the timing figure meaningless).
set -u
D="$HOME/Downloads"
OUT="${1:?usage: run.sh <output-dir>}"
mkdir -p "$OUT"
run() {
  slug="$1"; mp3="$2"
  printf '=== %s ===\n' "$slug"
  start=$(date +%s)
  npx tsx scripts/e2e-align.mjs "$mp3" ".cache/draft-quality/$slug/lyrics.txt" \
    ".cache/draft-quality/$slug/truth.json" > "$OUT/$slug.log" 2>&1
  printf '%s took %ss (exit %s)\n' "$slug" "$(( $(date +%s) - start ))" "$?"
}
run recollect "$D/re-zero-season-4-opening-full-recollect-by-konomi-suzuki-feat-ashnikko-lyrics-128-ytshorts.savetube.me.mp3"
run veil      "$D/veil.mp3"
run guitar    "$D/guitar-loneliness-and-blue-planet-128-ytshorts.savetube.me.mp3"
run stranger  "$D/stranger-than-heaven-theme-song-128-ytshorts.savetube.me.mp3"
echo ALL DONE
