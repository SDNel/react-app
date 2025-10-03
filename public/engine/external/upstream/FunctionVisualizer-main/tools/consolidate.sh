#!/usr/bin/env bash
set -Eeuo pipefail
IFS=$'\n\t'

# --- CONFIG (edit if your paths differ) ---
AP_ROOT="${AP_ROOT:-$HOME/Documents/AP Courses}"
DEST_ROOT="${DEST_ROOT:-$AP_ROOT/FunctionVisualizer}"
SRC_PROJ="${SRC_PROJ:-$AP_ROOT/PolynomialProject}"

echo "AP_ROOT      : $AP_ROOT"
echo "DEST_ROOT    : $DEST_ROOT"
echo "SRC_PROJ     : $SRC_PROJ"
echo

require() { command -v "$1" >/dev/null 2>&1 || { echo "ERROR: '$1' is required."; exit 1; }; }
copy_safe() {
  local src="$1" dst="$2"
  if [ -e "$src" ]; then
    mkdir -p "$(dirname "$dst")"
    rsync -a "$src" "$dst"
    echo "COPIED: $src  ->  $dst" >> "$MANIFEST"
  else
    echo "SKIP (missing): $src" >> "$MANIFEST"
  fi
}

# --- Ensure base layout ---
mkdir -p "$DEST_ROOT"/{demo,src/core/solver,src/core/polynomial,src/viz/adapters/plotly-diagnostics,external/pro-sources,docs/{plans,spec,review},prompts,test/legacy,tools}

MANIFEST="$DEST_ROOT/external/COPIED_FILES_MANIFEST.txt"
: > "$MANIFEST"
echo "# Copied & imported files (FunctionVisualizer consolidation)" >> "$MANIFEST"
echo "# $(date -u +"%Y-%m-%dT%H:%M:%SZ")" >> "$MANIFEST"
echo >> "$MANIFEST"

# --- Bring in the entire reconstruction folder as reference ---
if [ -d "$SRC_PROJ/polynomial-pro-reconstruction" ]; then
  rsync -a "$SRC_PROJ/polynomial-pro-reconstruction/" "$DEST_ROOT/external/polynomial-pro-reconstruction/"
  echo "COPIED TREE: $SRC_PROJ/polynomial-pro-reconstruction -> external/polynomial-pro-reconstruction/" >> "$MANIFEST"
else
  echo "SKIP (missing tree): $SRC_PROJ/polynomial-pro-reconstruction" >> "$MANIFEST"
fi

# --- Bring selected legacy scripts we’ll mine later ---
for f in \
  scripts/van-hoeij-lll.js \
  scripts/lll-polynomial-factor.js \
  scripts/pro-math.js \
  scripts/polynomial.js \
  scripts/polynomial-pro.js \
  scripts/main-pro.js \
  scripts/pro-polynomial-engine.js \
  scripts/pro-latex.js
do
  copy_safe "$SRC_PROJ/$f" "$DEST_ROOT/external/pro-sources/$(basename "$f")"
done

# --- Docs/specs/review artifacts ---
copy_safe "$SRC_PROJ/root-dragging-specification-v5.md" "$DEST_ROOT/docs/spec/root-dragging-specification-v5.md"
copy_safe "$SRC_PROJ/cluster-test/root-dragger-review/review/REVIEW_MANIFEST.md" "$DEST_ROOT/docs/review/REVIEW_MANIFEST.md"
copy_safe "$SRC_PROJ/cluster-test/root-dragger-review/review/FIX_SUMMARY_v5.md"    "$DEST_ROOT/docs/review/FIX_SUMMARY_v5.md"
copy_safe "$SRC_PROJ/cluster-test/root-dragger-review/review/OPEN_QUESTIONS.md"    "$DEST_ROOT/docs/review/OPEN_QUESTIONS.md"
copy_safe "$SRC_PROJ/cluster-test/phase4-implementation-plan-v7-FINAL.md"          "$DEST_ROOT/docs/plans/phase4-implementation-plan-v7-FINAL.md"

# --- Legacy tests (manual only) ---
for f in test-van-hoeij.html run-tests.html performance-test.html; do
  copy_safe "$SRC_PROJ/$f" "$DEST_ROOT/test/legacy/$f"
done

# --- Prompts ---
copy_safe "$SRC_PROJ/specification-review-prompt.md" "$DEST_ROOT/prompts/REVIEW_PROMPT.md"

echo
echo "Consolidation complete."
echo "Manifest: $MANIFEST"
