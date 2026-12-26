#!/bin/sh
# Opens the launcher and looks whether its window appears and stays.
#
# Usage: xvfb-run scripts/check-window.sh PROGRAM
set -eu

"$1" &
launcher=$!
trap 'kill "$launcher" 2>/dev/null || true' EXIT
timeout 60 xdotool search --sync --onlyvisible --name '^Crustline$' >/dev/null
sleep 5
kill -0 "$launcher"
echo "$1 has opened its window"
