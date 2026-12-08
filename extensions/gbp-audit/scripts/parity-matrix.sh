#!/bin/sh
# Runs the categories parity check across industries/cities, 3 runs each.
set -e
cd "$(dirname "$0")/.."
for q in "dentist near Jacksonville FL" "dentist near Miami FL" "roofing contractor Jacksonville FL" "restaurants Miami FL" "hotels Orlando FL" "plumber Tampa FL" "pest control Orlando FL" "hair salon Jacksonville FL" "lawyer Jacksonville FL"; do
  node scripts/parity.mjs "$q" "${RUNS:-3}" --place 2>&1 | grep -E "checks:|WRONG|MISMATCH|ours:|theirs:" | grep -v " 0 WRONG" || true
  echo "== $q"
done
