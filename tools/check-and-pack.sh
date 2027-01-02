#!/bin/sh
set -eu

case "${1:-}" in
  ""|--with-stable) ;;
  *) echo "Usage: sh tools/check-and-pack.sh [--with-stable]" >&2; exit 2 ;;
esac

out=$(mktemp -d "${TMPDIR:-/tmp}/tight-surface.XXXXXXXX")
printf 'RC output %s\n' "$out"

npm run check
python3 -IB tools/skill_check.py
ASTRO_TELEMETRY_DISABLED=1 npm run build --prefix site
python3 -IB tools/site_drawer_test.py

pack=$PWD/skill/pack.mjs
cd "$out"
node "$pack" 3.0.0-rc.1
if [ "${1:-}" = --with-stable ]; then
  node "$pack" 3.0.0
fi
