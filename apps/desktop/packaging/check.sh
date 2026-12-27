#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../dist"
cd "$(ls -dt 20*/ | head -1)"
shasum -a 256 -c SHA256SUMS.txt
volume=$(mktemp -d)
destination=$(mktemp -d)
hdiutil attach Your-LMS-Test-*.dmg -mountpoint "$volume" -nobrowse -readonly
trap 'hdiutil detach "$volume"' EXIT
ditto "$volume/Your LMS Test.app" "$destination/Your LMS Test.app"
binary="$destination/Your LMS Test.app/Contents/MacOS/Your LMS Test"
lipo "$binary" -verify_arch "$(uname -m)"
"$binary" --sample-lesson
