#!/usr/bin/env bash
# usage: scripts/export-pdf.sh <out.pdf> [expectedPages]
# Exports the deck in print mode (no animations, finished states, links on).
# Slidev's export sometimes writes a tiny broken file on the first try, so it
# retries until the PDF is over 1 MB, then reports the page count.
set -u
OUT=${1:?usage: export-pdf.sh <out.pdf> [expectedPages]}
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
for i in 1 2 3; do
  npx slidev export --executable-path "$CHROME" --output "$OUT" --wait 4000 --timeout 120000 >/dev/null 2>&1
  s=$(stat -f%z "$OUT" 2>/dev/null || stat -c%s "$OUT")
  echo "try $i: $s bytes"
  [ "$s" -gt 1000000 ] && break
done
python3 "$(dirname "$0")/pdf-check.py" "$OUT" "${2:-}"
