# The JS target registers the public Canvas callbacks during startup.
param()

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $root
try {
  moon build --target js --release
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
  Copy-Item -LiteralPath "_build/js/release/build/examples/canvas/canvas.js" -Destination "examples/canvas/canvas.js"
} finally {
  Pop-Location
}
