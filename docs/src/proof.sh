#!/usr/bin/env bash
# Renders each page of an HTML source to a PNG so the layout can be proof-read.
# Usage: bash docs/src/proof.sh 01-architecture.html
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROOF="$HERE/.proof"
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"

FILE="${1:-01-architecture.html}"
BASE="${FILE%.html}"
mkdir -p "$PROOF"

PAGES=$(grep -c '<section class="page' "$HERE/$FILE")
echo "proofing $FILE ($PAGES pages)"

for i in $(seq 1 "$PAGES"); do
  TMP="$HERE/.proof_tmp_$i.html"
  # keep only page i visible
  sed "s|</head>|<style>.page{display:none!important}.page:nth-of-type($i){display:block!important}body{background:#fff}</style></head>|" \
      "$HERE/$FILE" > "$TMP"
  "$EDGE" --headless=new --disable-gpu --hide-scrollbars \
          --user-data-dir="$(cygpath -w "$PROOF/.edge-$BASE-$i")" \
          --run-all-compositor-stages-before-draw --virtual-time-budget=2500 \
          --window-size=794,1123 \
          --screenshot="$(cygpath -w "$PROOF/${BASE}-p$i.png")" \
          "file:///$(cygpath -m "$TMP")" >/dev/null 2>&1
  rm -f "$TMP"
  echo "  page $i -> .proof/${BASE}-p$i.png"
done
