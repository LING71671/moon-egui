#!/usr/bin/env sh
# The JS target registers the public Canvas callbacks during startup.
set -eu

cd "$(dirname "$0")/.."
moon build --target js --release
cp _build/js/release/build/examples/canvas/canvas.js examples/canvas/canvas.js
