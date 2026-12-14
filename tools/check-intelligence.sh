#!/usr/bin/env bash
set -euo pipefail
chrome=${CHROME:-$(command -v google-chrome || command -v chromium || true)}
[[ -n "$chrome" ]] || { echo 'Set CHROME to a Chrome or Chromium executable.' >&2; exit 1; }
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
for width in 1280 390; do
  flags=(--headless --disable-background-networking --disable-extensions --no-first-run "--window-size=$width,900")
  if [[ "${CI:-}" == true ]]; then flags+=(--no-sandbox --disable-dev-shm-usage); fi
  CHECK_INTELLIGENCE=1 node tools/dashboard/check-chrome.mjs "$chrome" "$1" "${flags[@]}" --user-data-dir="$scratch/profile-$width"
done
