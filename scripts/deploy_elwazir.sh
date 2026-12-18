#!/usr/bin/env bash
# Deploy the static site to https://tazkiyah.elwazir.org (self-hosted Caddy).
set -euo pipefail
cd "$(dirname "$0")/.."

SLUG=tazkiyah
HOST=admin@ssh.elwazir.org
DEST=/mnt/ZFS/elwazir-apps/www/$SLUG
SSH_CMD='ssh -o ProxyCommand="cloudflared access ssh --hostname %h"'

OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
chmod 755 "$OUT"  # mktemp is 0700; rsync -a would copy that to the served root

# Plain static site: copy only runtime files.
cp index.html manifest.json sw.js "$OUT"/
cp -R assets audio css data icons js "$OUT"/
find "$OUT" -name '.*' -exec rm -rf {} +

[ -f "$OUT/index.html" ] || { echo "index.html missing; refusing to deploy" >&2; exit 1; }

eval "$SSH_CMD" "$HOST" "mkdir -p '$DEST'"
rsync -az --delete -e "$SSH_CMD" "$OUT"/ "$HOST:$DEST/"
echo "Deployed to https://$SLUG.elwazir.org/"
