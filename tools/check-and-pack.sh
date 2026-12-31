#!/bin/sh
set -eu

out=$(mktemp -d "${TMPDIR:-/tmp}/tight-surface.XXXXXXXX")
printf 'RC output %s\n' "$out"

npm run check
python3 -IB tools/skill_check.py
ASTRO_TELEMETRY_DISABLED=1 npm run build --prefix site

pack=$PWD/skill/pack.mjs
cd "$out"
exec node "$pack" 3.0.0-rc.1
