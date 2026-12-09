#!/usr/bin/env bash
# Refresh the vendored mplayer copy from an mplayer checkout and reapply the
# DSH adaptations recorded in patches/mplayer-dsh.patch.
#
# Usage: scripts/sync-from-mplayer.sh [path-to-mplayer-checkout]
set -euo pipefail

plugin_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mplayer_source="${1:-$HOME/workspace/mplayer}"
vendor="$plugin_root/vendor/mplayer"
patch_file="$plugin_root/patches/mplayer-dsh.patch"

if [[ ! -d "$mplayer_source/src" ]]; then
  echo "mplayer checkout not found: $mplayer_source" >&2
  exit 1
fi

rsync -a --delete --exclude '__tests__' "$mplayer_source/src/" "$vendor/src/"
rsync -a --delete --exclude '__tests__' "$mplayer_source/server/" "$vendor/server/"
cp "$mplayer_source/tsconfig.json" "$vendor/tsconfig.json"

# -F 0: require exact context. A fuzzed apply would silently move adaptations
# and leave .orig backups that the next patch generation mistakes for sources.
if ! patch -p1 -d "$vendor" -F 0 --dry-run < "$patch_file" >/dev/null 2>&1; then
  echo "The DSH adaptation patch no longer applies to this mplayer checkout." >&2
  echo "Resolve the conflict in $patch_file, then run: node scripts/build.mjs" >&2
  exit 1
fi
patch -p1 -d "$vendor" -F 0 < "$patch_file" >/dev/null
find "$vendor" -type f \( -name '*.orig' -o -name '*.rej' \) -delete

node "$plugin_root/scripts/build.mjs"
echo "Synced $mplayer_source into $vendor and rebuilt index.js/client.js"
