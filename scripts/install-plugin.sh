#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ -f "$ROOT/scripts/install-plugin.mjs" ]]; then
  exec node "$ROOT/scripts/install-plugin.mjs"
fi
TMP="$(mktemp -d)"
curl -fsSL "https://github.com/jiojiomelo/three/archive/refs/heads/cursor/prompt-gate-tool-4d46.tar.gz" | tar -xz -C "$TMP"
node "$TMP"/three-*/scripts/install-plugin.mjs
