#!/usr/bin/env bash
# Refresh the vendored Grid copy from a Grid checkout and reapply the DSH
# adaptations recorded in patches/grid-dsh.patch.
#
# Usage: scripts/sync-from-grid.sh [path-to-grid-checkout]
set -euo pipefail

plugin_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
grid_source="${1:-$HOME/workspace/grid}"
vendor="$plugin_root/vendor/grid"
patch_file="$plugin_root/patches/grid-dsh.patch"

if [[ ! -d "$grid_source/src" ]]; then
  echo "Grid checkout not found: $grid_source" >&2
  exit 1
fi

rsync -a --delete "$grid_source/src/" "$vendor/src/"
rsync -a --delete "$grid_source/shared/" "$vendor/shared/"
rsync -a --delete "$grid_source/server/" "$vendor/server/"
cp "$grid_source/index.html" "$vendor/index.html"
cp "$grid_source/tsconfig.json" "$vendor/tsconfig.json"

if ! patch -p1 -d "$vendor" --dry-run < "$patch_file" >/dev/null 2>&1; then
  echo "The DSH adaptation patch no longer applies to this Grid checkout." >&2
  echo "Resolve the conflict in $patch_file, then run: node scripts/build.mjs" >&2
  exit 1
fi
patch -p1 -d "$vendor" < "$patch_file" >/dev/null

node "$plugin_root/scripts/build.mjs"
echo "Synced $grid_source into $vendor and rebuilt index.js/client.js"
