#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "$0")/.."
echo "Serving $(pwd) on http://localhost:8011 …"
python3 -m http.server 8011 &
PID=$!
sleep 0.8
open "http://localhost:8011/prototype/index.html" >/dev/null 2>&1 || true
wait $PID
