#!/usr/bin/env bash
# Renders each HTML source in docs/src to a print-ready A4 PDF using headless Edge.
# Usage:  bash docs/src/build.sh            -> build all three PDFs
#         bash docs/src/build.sh 02         -> build only the "02" document
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$(cd "$HERE/.." && pwd)/pdf"
PROOF="$HERE/.proof"

EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
[ -f "$EDGE" ] || { echo "Edge not found at $EDGE"; exit 1; }

mkdir -p "$OUT"

build_one () {
  local key="$1" title="$2" file="$3"
  local src="$HERE/$file"
  local pdf="$OUT/$key.pdf"
  echo "  -> $key.pdf"
  "$EDGE" --headless=new --disable-gpu --no-pdf-header-footer \
          --user-data-dir="$(cygpath -w "$HERE/.edge-build-$key")" \
          --run-all-compositor-stages-before-draw --virtual-time-budget=4000 \
          --print-to-pdf="$(cygpath -w "$pdf")" \
          "file:///$(cygpath -m "$src")" >/dev/null 2>&1
  if [ -f "$pdf" ]; then
    echo "     ok $(du -h "$pdf" | cut -f1)"
  else
    echo "     FAILED - no pdf produced"; exit 1
  fi
}

TARGET="${1:-all}"

if [ "$TARGET" = "all" ] || [ "$TARGET" = "01" ]; then
  build_one "01-architecture"    "Architecture"    "01-architecture.html"
fi
if [ "$TARGET" = "all" ] || [ "$TARGET" = "02" ]; then
  build_one "02-workflow"        "Workflow"        "02-workflow.html"
fi
if [ "$TARGET" = "all" ] || [ "$TARGET" = "03" ]; then
  build_one "03-how-it-works"    "How It Works"    "03-how-it-works.html"
fi
if [ "$TARGET" = "all" ] || [ "$TARGET" = "iv" ]; then
  build_one "04-interview-demo"  "Interview Notes" "interview-demo.html"
fi
if [ "$TARGET" = "all" ] || [ "$TARGET" = "05" ]; then
  build_one "05-simple-architecture" "Simple Architecture" "05-simple-architecture.html"
fi

echo "PDFs written to: $OUT"
