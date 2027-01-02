#!/bin/sh
set -eu

case "${1:-}" in
  ""|--with-stable) ;;
  *) echo "Usage: sh tools/check-and-pack.sh [--with-stable]" >&2; exit 2 ;;
esac

out=$(mktemp -d "${TMPDIR:-/tmp}/tight-surface.XXXXXXXX")
if [ "${1:-}" = --with-stable ]; then
  version=$(node -p "require('./skill/contracts.json').target")
  printf 'Stable output %s\n' "$out"
else
  version=0.0.0-local.1
  printf 'Local output %s\n' "$out"
fi

npm run check
python3 -IB tools/readme_check_test.py
python3 -IB tools/skill_check.py
ASTRO_TELEMETRY_DISABLED=1 npm run build --prefix site
python3 -IB tools/site_drawer_test.py

pack=$PWD/skill/pack.mjs
cd "$out"
node "$pack" "$version"
